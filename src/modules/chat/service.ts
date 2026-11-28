import type { LlmProvider } from "@/shared/adapters/llm";
import type { EmbeddingProvider } from "@/shared/adapters/embedding";
import { retrieveGroundedChunks, type VectorSearchSource } from "@/modules/retrieval";
import {
  buildGroundedUserPrompt,
  INSUFFICIENT_EVIDENCE_MESSAGE,
  QA_PROMPT_VERSION,
  QA_SYSTEM_PROMPT,
} from "./prompts/qa.v1";
import { validateLlmAnswer, type ValidatedAnswerResult } from "./validation/citationValidator";

export interface AskGroundedQuestionInput {
  workspaceId: string;
  paperIds: string[];
  question: string;
  model?: string;
  similarityThreshold?: number;
  topK?: number;
}

export interface AskGroundedQuestionOutput extends ValidatedAnswerResult {
  retrievedChunkIds: string[];
  topSimilarity: number;
  promptVersion: string;
  model: string;
  usage: {
    promptTokens: number;
    completionTokens: number;
    latencyMs: number;
  };
}

/**
 * Core Citation-Grounded Q&A Service.
 * 1. Retrieves workspace-scoped chunks with similarity threshold + MMR.
 * 2. If no chunk passes threshold -> immediate honest refusal (zero LLM cost).
 * 3. Builds delimited untrusted-context prompt -> calls LLM in JSON mode.
 * 4. Runs deterministic citation validator before returning to caller.
 */
export async function askGroundedQuestion(
  input: AskGroundedQuestionInput,
  deps: {
    llm: LlmProvider;
    embedder: EmbeddingProvider;
    vectorSource: VectorSearchSource;
  },
): Promise<AskGroundedQuestionOutput> {
  const start = Date.now();
  const model = input.model ?? "gpt-4o-mini";

  const { chunks, topSimilarity } = await retrieveGroundedChunks(
    input.question,
    {
      workspaceId: input.workspaceId,
      paperIds: input.paperIds,
      similarityThreshold: input.similarityThreshold ?? 0.6,
      topK: input.topK ?? 8,
    },
    {
      embedder: deps.embedder,
      vectorSource: deps.vectorSource,
    },
  );

  if (chunks.length === 0) {
    return {
      answer: INSUFFICIENT_EVIDENCE_MESSAGE,
      confidence: "NONE",
      insufficientEvidence: true,
      citations: [],
      retrievedChunkIds: [],
      topSimilarity,
      promptVersion: QA_PROMPT_VERSION,
      model,
      metrics: {
        claimsTotal: 0,
        claimsVerified: 0,
        citationsStripped: 0,
        groundedness: 0,
        refusalReason: "NO_VERIFIED_CITATIONS",
      },
      usage: {
        promptTokens: 0,
        completionTokens: 0,
        latencyMs: Date.now() - start,
      },
    };
  }

  const userPrompt = buildGroundedUserPrompt(input.question, chunks);

  const completion = await deps.llm.complete({
    model,
    temperature: 0.1,
    maxTokens: 800,
    jsonMode: true,
    messages: [
      { role: "system", content: QA_SYSTEM_PROMPT },
      { role: "user", content: userPrompt },
    ],
  });

  const validated = validateLlmAnswer(completion.content, chunks, {
    topSimilarity,
    allowedPaperIds: new Set(input.paperIds),
  });

  return {
    ...validated,
    retrievedChunkIds: chunks.map((c) => c.chunkId),
    topSimilarity,
    promptVersion: QA_PROMPT_VERSION,
    model: completion.model,
    usage: {
      promptTokens: completion.usage.promptTokens,
      completionTokens: completion.usage.completionTokens,
      latencyMs: Date.now() - start,
    },
  };
}
