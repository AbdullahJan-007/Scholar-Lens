import { sha256Hex } from "@/shared/hash";

export const CHUNKER_VERSION = "v1";

export interface ParsedSectionInput {
  sectionId?: string;
  title: string;
  pageStart: number;
  pageEnd: number;
  text: string;
  kind?: "TEXT" | "TABLE" | "FIGURE";
}

export interface ChunkingOptions {
  maxTokens?: number;
  minTokens?: number;
  overlapRatio?: number;
  paperTitle?: string;
}

export interface GeneratedChunk {
  chunkIndex: number;
  sectionId?: string;
  sectionTitle: string;
  kind: "TEXT" | "TABLE" | "FIGURE";
  pageStart: number;
  pageEnd: number;
  content: string;
  embeddingText: string;
  contentHash: string;
  tokenCount: number;
  chunkerVersion: string;
}

const ABBREVIATIONS = new Set([
  "dr.", "mr.", "mrs.", "ms.", "prof.", "fig.", "eq.", "al.", "et.", "e.g.",
  "i.e.", "vs.", "etc.", "sec.", "tab.", "vol.", "no.", "pp.", "ref.",
]);

export function estimateTokens(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  // Standard academic English approximation: ~1.33 tokens per whitespace word
  return Math.ceil(words * 1.33);
}

/**
 * Abbreviation-aware sentence splitter suitable for scholarly text ("et al.", "Fig. 2", "e.g.").
 */
export function splitAcademicSentences(text: string): string[] {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];

  const words = cleaned.split(" ");
  const sentences: string[] = [];
  let current: string[] = [];

  for (let i = 0; i < words.length; i++) {
    const word = words[i] ?? "";
    current.push(word);

    const endsSentence = /[.!?]["')\]]*$/.test(word);
    const lower = word.toLowerCase().replace(/["')\]]+$/g, "");
    const isAbbrev = ABBREVIATIONS.has(lower) || /^[A-Z]\.$/.test(word);
    const nextWord = words[i + 1];
    const nextStartsUpperOrNumber = nextWord ? /^[A-Z0-9"(\[]/.test(nextWord) : true;

    if (endsSentence && !isAbbrev && nextStartsUpperOrNumber) {
      sentences.push(current.join(" ").trim());
      current = [];
    }
  }

  if (current.length > 0) {
    sentences.push(current.join(" ").trim());
  }

  return sentences.filter(Boolean);
}

/**
 * Stage 9: Section-aware, sentence-boundary chunker (v1).
 * - Never crosses section boundaries
 * - Target max ~480 tokens, min ~120 tokens, ~15% sentence overlap
 * - Prepends contextual header ("Paper Title › Section") to embeddingText only
 */
export function chunkPaperSections(
  sections: ParsedSectionInput[],
  options: ChunkingOptions = {},
): GeneratedChunk[] {
  const maxTokens = options.maxTokens ?? 480;
  const minTokens = options.minTokens ?? 120;
  const overlapTokens = Math.max(1, Math.floor(maxTokens * (options.overlapRatio ?? 0.15)));
  const paperTitle = options.paperTitle?.trim() || "Untitled Paper";

  const chunks: GeneratedChunk[] = [];
  let chunkIndex = 0;

  for (const section of sections) {
    const trimmed = section.text.trim();
    if (!trimmed) continue;

    const kind = section.kind ?? "TEXT";

    // Tables and figure captions stay atomic unless they exceed maxTokens
    if (kind === "TABLE" || kind === "FIGURE") {
      chunks.push(
        buildChunk(chunkIndex++, section, trimmed, paperTitle, kind),
      );
      continue;
    }

    const sentences = splitAcademicSentences(trimmed);
    const sectionChunks: string[] = [];
    let buffer: string[] = [];
    let bufferTokens = 0;

    for (const sentence of sentences) {
      const sTokens = estimateTokens(sentence);

      if (buffer.length > 0 && bufferTokens + sTokens > maxTokens && bufferTokens >= minTokens) {
        sectionChunks.push(buffer.join(" "));

        // Build ~15% sentence overlap from tail of buffer
        const overlapBuf: string[] = [];
        let overlapCount = 0;
        for (let i = buffer.length - 1; i >= 0; i--) {
          const prev = buffer[i] ?? "";
          const prevTok = estimateTokens(prev);
          if (overlapCount + prevTok > overlapTokens && overlapBuf.length > 0) break;
          overlapBuf.unshift(prev);
          overlapCount += prevTok;
        }
        buffer = overlapBuf;
        bufferTokens = overlapCount;
      }

      buffer.push(sentence);
      bufferTokens += sTokens;
    }

    if (buffer.length > 0) {
      const tailText = buffer.join(" ");
      const tailTokens = estimateTokens(tailText);

      // Merge tiny trailing chunk into previous chunk in the same section if it fits
      const prevChunk = sectionChunks[sectionChunks.length - 1];
      if (
        prevChunk &&
        tailTokens < minTokens &&
        estimateTokens(prevChunk) + tailTokens <= Math.floor(maxTokens * 1.15)
      ) {
        sectionChunks[sectionChunks.length - 1] = `${prevChunk} ${tailText}`;
      } else {
        sectionChunks.push(tailText);
      }
    }

    for (const content of sectionChunks) {
      chunks.push(buildChunk(chunkIndex++, section, content, paperTitle, kind));
    }
  }

  return chunks;
}

function buildChunk(
  chunkIndex: number,
  section: ParsedSectionInput,
  content: string,
  paperTitle: string,
  kind: "TEXT" | "TABLE" | "FIGURE",
): GeneratedChunk {
  return {
    chunkIndex,
    sectionId: section.sectionId,
    sectionTitle: section.title,
    kind,
    pageStart: section.pageStart,
    pageEnd: section.pageEnd,
    content,
    embeddingText: `${paperTitle} › ${section.title}\n\n${content}`,
    contentHash: sha256Hex(content),
    tokenCount: estimateTokens(content),
    chunkerVersion: CHUNKER_VERSION,
  };
}
