import { z } from "zod";
import type { RetrievedChunk } from "@/modules/retrieval/service";
import { stripJsonFences } from "@/shared/adapters/gemini";
import { INSUFFICIENT_EVIDENCE_MESSAGE } from "../prompts/qa.v1";

export type ConfidenceLevel = "HIGH" | "MEDIUM" | "LOW" | "NONE";

export const rawLlmAnswerSchema = z.object({
  insufficientEvidence: z.boolean(),
  answer: z.string(),
  claims: z
    .array(
      z.object({
        text: z.string().min(1),
        citations: z.array(
          z.object({
            ref: z.string().min(1),
            quote: z.string().min(1),
          }),
        ),
      }),
    )
    .default([]),
});

export type RawLlmAnswer = z.infer<typeof rawLlmAnswerSchema>;

export interface VerifiedCitation {
  marker: number;
  ref: string;
  paperId: string;
  paperTitle: string;
  chunkId: string;
  page: number;
  section: string;
  quote: string;
  matchScore: number;
  verified: true;
}

export interface ValidationMetrics {
  claimsTotal: number;
  claimsVerified: number;
  citationsStripped: number;
  groundedness: number;
  refusalReason: "NONE" | "MODEL_REFUSED" | "NO_VERIFIED_CITATIONS" | "LOW_GROUNDEDNESS" | "INVALID_JSON";
}

export interface ValidatedAnswerResult {
  answer: string;
  confidence: ConfidenceLevel;
  insufficientEvidence: boolean;
  citations: VerifiedCitation[];
  metrics: ValidationMetrics;
}

/**
 * Normalizes text for robust quote-to-chunk verification:
 * lowercase, NFKC, unify quotes/dashes, de-hyphenate, collapse whitespace.
 */
export function normalizeForQuoteMatch(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u2018\u2019\u201C\u201D]/g, "'")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/([a-z])-\s+([a-z])/g, "$1$2")
    .replace(/[^a-z0-9\s.'%-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Token-set containment ratio: fraction of normalized quote tokens present in the chunk.
 * Exact substring match immediately returns 1.0.
 */
export function quoteMatchScore(quote: string, chunkContent: string): number {
  const normQuote = normalizeForQuoteMatch(quote);
  const normChunk = normalizeForQuoteMatch(chunkContent);

  if (!normQuote || !normChunk) return 0;
  if (normChunk.includes(normQuote)) return 1.0;

  const quoteTokens = normQuote.split(" ").filter((t) => t.length > 0);
  if (quoteTokens.length === 0) return 0;

  const chunkTokenSet = new Set(normChunk.split(" ").filter((t) => t.length > 0));
  let matched = 0;
  for (const tok of quoteTokens) {
    if (chunkTokenSet.has(tok)) matched += 1;
  }

  return matched / quoteTokens.length;
}

/**
 * AI-01 / AI-02 / AI-03: Deterministic post-generation citation validator.
 * - Verifies every citation's chunk ref exists in retrievedChunks
 * - Verifies quote matches chunk text (>= threshold, default 0.85)
 * - Always sources page, section, and paperId from the DB chunk record (never the LLM)
 * - Strips uncited claims; refuses if zero verified claims or groundedness < 0.5
 */
export function validateLlmAnswer(
  rawJsonOrObject: string | RawLlmAnswer,
  retrievedChunks: RetrievedChunk[],
  options: {
    quoteThreshold?: number;
    topSimilarity?: number;
    allowedPaperIds?: Set<string>;
  } = {},
): ValidatedAnswerResult {
  const quoteThreshold = options.quoteThreshold ?? 0.85;
  const topSimilarity = options.topSimilarity ?? retrievedChunks[0]?.similarity ?? 0;

  let parsed: RawLlmAnswer;
  if (typeof rawJsonOrObject === "string") {
    try {
      const json = JSON.parse(stripJsonFences(rawJsonOrObject)) as unknown;
      const check = rawLlmAnswerSchema.safeParse(json);
      if (!check.success) {
        return buildRefusal("INVALID_JSON", 0, 0);
      }
      parsed = check.data;
    } catch {
      return buildRefusal("INVALID_JSON", 0, 0);
    }
  } else {
    parsed = rawJsonOrObject;
  }

  if (parsed.insufficientEvidence || parsed.claims.length === 0) {
    return buildRefusal("MODEL_REFUSED", parsed.claims.length, 0);
  }

  const chunkByRef = new Map<string, RetrievedChunk>(
    retrievedChunks.map((c) => [c.ref, c]),
  );

  let citationsStripped = 0;
  const verifiedCitations: VerifiedCitation[] = [];
  const citationKeyToMarker = new Map<string, number>();
  const keptClaimStrings: string[] = [];

  for (const claim of parsed.claims) {
    const claimMarkers: number[] = [];

    for (const cit of claim.citations) {
      const chunk = chunkByRef.get(cit.ref);
      if (!chunk) {
        citationsStripped += 1;
        continue;
      }

      // R7: Prevent cross-paper misattribution if scope restricted
      if (options.allowedPaperIds && !options.allowedPaperIds.has(chunk.paperId)) {
        citationsStripped += 1;
        continue;
      }

      const score = quoteMatchScore(cit.quote, chunk.content);
      if (score < quoteThreshold) {
        citationsStripped += 1;
        continue;
      }

      const dedupeKey = `${chunk.chunkId}:${normalizeForQuoteMatch(cit.quote)}`;
      let marker = citationKeyToMarker.get(dedupeKey);
      if (!marker) {
        marker = verifiedCitations.length + 1;
        citationKeyToMarker.set(dedupeKey, marker);
        verifiedCitations.push({
          marker,
          ref: chunk.ref,
          paperId: chunk.paperId,
          paperTitle: chunk.paperTitle,
          chunkId: chunk.chunkId,
          page: chunk.pageStart,
          section: chunk.sectionTitle,
          quote: cit.quote.trim(),
          matchScore: Number(score.toFixed(3)),
          verified: true,
        });
      }

      if (!claimMarkers.includes(marker)) {
        claimMarkers.push(marker);
      }
    }

    if (claimMarkers.length > 0) {
      const cleanClaim = claim.text.replace(/\s*\[C?\d+\]/g, "").trim();
      const markerSuffix = claimMarkers.map((m) => `[${m}]`).join("");
      keptClaimStrings.push(`${cleanClaim} ${markerSuffix}`);
    }
  }

  const claimsTotal = parsed.claims.length;
  const claimsVerified = keptClaimStrings.length;
  const groundedness = claimsTotal > 0 ? claimsVerified / claimsTotal : 0;

  if (claimsVerified === 0 || verifiedCitations.length === 0) {
    return buildRefusal("NO_VERIFIED_CITATIONS", claimsTotal, citationsStripped);
  }

  if (groundedness < 0.5) {
    return buildRefusal("LOW_GROUNDEDNESS", claimsTotal, citationsStripped);
  }

  const confidence: ConfidenceLevel =
    verifiedCitations.length >= 2 && topSimilarity >= 0.75
      ? "HIGH"
      : groundedness >= 0.8
        ? "MEDIUM"
        : "LOW";

  return {
    answer: keptClaimStrings.join(" "),
    confidence,
    insufficientEvidence: false,
    citations: verifiedCitations,
    metrics: {
      claimsTotal,
      claimsVerified,
      citationsStripped,
      groundedness: Number(groundedness.toFixed(3)),
      refusalReason: "NONE",
    },
  };
}

function buildRefusal(
  reason: ValidationMetrics["refusalReason"],
  claimsTotal: number,
  citationsStripped: number,
): ValidatedAnswerResult {
  return {
    answer: INSUFFICIENT_EVIDENCE_MESSAGE,
    confidence: "NONE",
    insufficientEvidence: true,
    citations: [],
    metrics: {
      claimsTotal,
      claimsVerified: 0,
      citationsStripped,
      groundedness: 0,
      refusalReason: reason,
    },
  };
}
