import { cosineSimilarity, type EmbeddingProvider } from "@/shared/adapters/embedding";
import { estimateTokens } from "@/modules/ingestion";

export interface StoredChunkRecord {
  id: string;
  workspaceId: string;
  paperId: string;
  paperTitle: string;
  sectionTitle: string;
  pageStart: number;
  pageEnd: number;
  content: string;
  embedding: number[];
}

export interface RetrievedChunk {
  ref: string; // C1, C2, ...
  chunkId: string;
  workspaceId: string;
  paperId: string;
  paperTitle: string;
  sectionTitle: string;
  pageStart: number;
  pageEnd: number;
  content: string;
  similarity: number;
}

export interface RetrievalOptions {
  workspaceId: string;
  paperIds: string[];
  topK?: number;
  candidateK?: number;
  similarityThreshold?: number;
  maxChunksPerPaper?: number;
  maxContextTokens?: number;
  mmrLambda?: number;
}

export interface VectorSearchSource {
  searchByVector(
    workspaceId: string,
    paperIds: string[],
    queryVector: number[],
    limit: number,
  ): Promise<Array<StoredChunkRecord & { similarity: number }>>;
}

/**
 * In-memory vector search source (used in tests & offline demo mode).
 * Enforces mandatory workspaceId & paperIds filtering (SEC-01).
 */
export class InMemoryVectorSearchSource implements VectorSearchSource {
  constructor(private readonly getAllChunks: () => StoredChunkRecord[]) {}

  async searchByVector(
    workspaceId: string,
    paperIds: string[],
    queryVector: number[],
    limit: number,
  ): Promise<Array<StoredChunkRecord & { similarity: number }>> {
    const allowedPapers = new Set(paperIds);
    return this.getAllChunks()
      .filter((c) => c.workspaceId === workspaceId && allowedPapers.has(c.paperId))
      .map((c) => ({
        ...c,
        similarity: cosineSimilarity(queryVector, c.embedding),
      }))
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, limit);
  }
}

/**
 * Workspace-scoped semantic retrieval with similarity gating, MMR diversification,
 * per-paper chunk cap, and strict context token budget.
 */
export async function retrieveGroundedChunks(
  query: string,
  options: RetrievalOptions,
  deps: {
    embedder: EmbeddingProvider;
    vectorSource: VectorSearchSource;
  },
): Promise<{ chunks: RetrievedChunk[]; topSimilarity: number }> {
  const candidateK = options.candidateK ?? 24;
  const topK = options.topK ?? 8;
  const threshold = options.similarityThreshold ?? 0.6;
  const maxPerPaper = options.maxChunksPerPaper ?? 4;
  const maxContextTokens = options.maxContextTokens ?? 6000;
  const mmrLambda = options.mmrLambda ?? 0.7;

  const [queryVector] = await deps.embedder.embedBatch([query]);
  if (!queryVector) return { chunks: [], topSimilarity: 0 };

  const candidates = await deps.vectorSource.searchByVector(
    options.workspaceId,
    options.paperIds,
    queryVector,
    candidateK,
  );

  const topSimilarity = candidates[0]?.similarity ?? 0;

  // Enforce workspace isolation again defensively + similarity threshold
  const qualified = candidates.filter(
    (c) => c.workspaceId === options.workspaceId && c.similarity >= threshold,
  );

  if (qualified.length === 0) {
    return { chunks: [], topSimilarity };
  }

  // MMR diversification + per-paper cap + token budget
  const selected: Array<StoredChunkRecord & { similarity: number }> = [];
  const remaining = [...qualified];
  const paperCounts = new Map<string, number>();
  let totalTokens = 0;

  while (selected.length < topK && remaining.length > 0) {
    let bestIdx = -1;
    let bestScore = -Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const cand = remaining[i]!;
      const count = paperCounts.get(cand.paperId) ?? 0;
      if (count >= maxPerPaper) continue;

      let maxSimToSelected = 0;
      for (const sel of selected) {
        const sim = cosineSimilarity(cand.embedding, sel.embedding);
        if (sim > maxSimToSelected) maxSimToSelected = sim;
      }

      const mmrScore = mmrLambda * cand.similarity - (1 - mmrLambda) * maxSimToSelected;
      if (mmrScore > bestScore) {
        bestScore = mmrScore;
        bestIdx = i;
      }
    }

    if (bestIdx === -1) break;
    const picked = remaining.splice(bestIdx, 1)[0]!;
    const chunkTokens = estimateTokens(picked.content);
    if (selected.length > 0 && totalTokens + chunkTokens > maxContextTokens) {
      continue;
    }

    selected.push(picked);
    paperCounts.set(picked.paperId, (paperCounts.get(picked.paperId) ?? 0) + 1);
    totalTokens += chunkTokens;
  }

  const chunks: RetrievedChunk[] = selected.map((c, idx) => ({
    ref: `C${idx + 1}`,
    chunkId: c.id,
    workspaceId: c.workspaceId,
    paperId: c.paperId,
    paperTitle: c.paperTitle,
    sectionTitle: c.sectionTitle,
    pageStart: c.pageStart,
    pageEnd: c.pageEnd,
    content: c.content,
    similarity: Number(c.similarity.toFixed(4)),
  }));

  return { chunks, topSimilarity: Number(topSimilarity.toFixed(4)) };
}
