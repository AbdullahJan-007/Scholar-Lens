import { DependencyUnavailableError } from "../errors";

export interface EmbeddingProvider {
  readonly name: string;
  readonly model: string;
  readonly dimensions: number;
  embedBatch(texts: string[]): Promise<number[][]>;
}

/**
 * ARCH-05: OpenAI-compatible embedding provider with batching and timeout.
 */
export class OpenAiCompatibleEmbeddingProvider implements EmbeddingProvider {
  public readonly name = "openai-compatible";

  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
    public readonly model = "text-embedding-3-small",
    public readonly dimensions = 1536,
  ) {}

  async embedBatch(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30_000);

    try {
      const res = await fetch(`${this.baseUrl.replace(/\/$/, "")}/embeddings`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          input: texts,
        }),
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (!res.ok) {
        throw new DependencyUnavailableError("embedding-provider");
      }

      const data = (await res.json()) as {
        data?: Array<{ index: number; embedding: number[] }>;
      };

      const sorted = [...(data.data ?? [])].sort((a, b) => a.index - b.index);
      return sorted.map((item) => item.embedding);
    } catch (err) {
      clearTimeout(timer);
      if (err instanceof DependencyUnavailableError) throw err;
      throw new DependencyUnavailableError("embedding-provider");
    }
  }
}

/**
 * Deterministic token-hashed embedding provider for offline dev, demo, and unit tests.
 * Uses signed feature hashing (unigrams + bigrams) + L2 normalization so cosine similarity
 * meaningfully captures lexical/topical overlap between academic queries and paper chunks.
 */
export class DeterministicHashEmbeddingProvider implements EmbeddingProvider {
  public readonly name = "deterministic-hash";
  public readonly model = "deterministic-hash-v1";

  constructor(public readonly dimensions = 1536) {}

  async embedBatch(texts: string[]): Promise<number[][]> {
    return texts.map((text) => this.embedSingle(text));
  }

  private embedSingle(text: string): number[] {
    const vec = new Array<number>(this.dimensions).fill(0);
    const tokens = text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length > 1);

    if (tokens.length === 0) return vec;

    const features: string[] = [...tokens];
    for (let i = 0; i < tokens.length - 1; i++) {
      features.push(`${tokens[i]}_${tokens[i + 1]}`);
    }

    for (const feature of features) {
      const h = fnv1a32(feature);
      const idx = h % this.dimensions;
      const sign = (h & 1) === 0 ? 1 : -1;
      vec[idx] = (vec[idx] ?? 0) + sign;
    }

    let normSq = 0;
    for (let i = 0; i < vec.length; i++) {
      const v = vec[i] ?? 0;
      normSq += v * v;
    }

    const norm = Math.sqrt(normSq);
    if (norm > 0) {
      for (let i = 0; i < vec.length; i++) {
        vec[i] = (vec[i] ?? 0) / norm;
      }
    }

    return vec;
  }
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    dot += av * bv;
    normA += av * av;
    normB += bv * bv;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

function fnv1a32(str: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}
