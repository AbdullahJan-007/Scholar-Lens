import type { LlmProvider } from "@/shared/adapters/llm";
import type { EmbeddingProvider } from "@/shared/adapters/embedding";
import type { VectorSearchSource } from "@/modules/retrieval";
import { askGroundedQuestion, type VerifiedCitation } from "@/modules/chat";

export const SUMMARY_PROMPT_VERSION = "summary.v1";

export interface CitedFacet {
  title: string;
  text: string;
  citations: VerifiedCitation[];
  insufficientEvidence: boolean;
}

export interface StructuredPaperSummary {
  paperId: string;
  promptVersion: string;
  generatedAt: string;
  facets: {
    problem: CitedFacet;
    method: CitedFacet;
    datasets: CitedFacet;
    results: CitedFacet;
    limitations: CitedFacet;
  };
}

const FACET_QUERIES: Array<{
  key: keyof StructuredPaperSummary["facets"];
  title: string;
  query: string;
}> = [
  {
    key: "problem",
    title: "Research Problem & Motivation",
    query: "What research problem, gap, or motivation does this paper address?",
  },
  {
    key: "method",
    title: "Methodology & Architecture",
    query: "What model architecture, algorithm, or methodology does this paper propose?",
  },
  {
    key: "datasets",
    title: "Datasets & Evaluation Setup",
    query: "What datasets, benchmarks, and evaluation metrics did this paper use?",
  },
  {
    key: "results",
    title: "Key Findings & Quantitative Results",
    query: "What were the main experimental results, BLEU, AUROC, accuracy, or improvements?",
  },
  {
    key: "limitations",
    title: "Limitations & Future Work",
    query: "What limitations, failure modes, or future work do the authors identify?",
  },
];

/**
 * Generates a fully citation-grounded structured summary across 5 academic facets.
 * Every facet runs through the same strict citation validator.
 */
export async function generateStructuredSummary(
  workspaceId: string,
  paperId: string,
  deps: {
    llm: LlmProvider;
    embedder: EmbeddingProvider;
    vectorSource: VectorSearchSource;
  },
): Promise<StructuredPaperSummary> {
  const results = await Promise.all(
    FACET_QUERIES.map(async (facet) => {
      const res = await askGroundedQuestion(
        {
          workspaceId,
          paperIds: [paperId],
          question: facet.query,
          similarityThreshold: 0.12, // lower for deterministic hash embeddings in demo
          topK: 4,
        },
        deps,
      );
      return [
        facet.key,
        {
          title: facet.title,
          text: res.insufficientEvidence ? "Not explicitly stated in the retrieved sections." : res.answer,
          citations: res.citations,
          insufficientEvidence: res.insufficientEvidence,
        } satisfies CitedFacet,
      ] as const;
    }),
  );

  const facets = Object.fromEntries(results) as StructuredPaperSummary["facets"];

  return {
    paperId,
    promptVersion: SUMMARY_PROMPT_VERSION,
    generatedAt: new Date().toISOString(),
    facets,
  };
}
