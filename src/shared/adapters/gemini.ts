import { DependencyUnavailableError } from "../errors";
import type {
  LlmCompletionRequest,
  LlmCompletionResponse,
  LlmProvider,
} from "./llm";
import type { EmbeddingProvider } from "./embedding";

/**
 * Native Google Gemini LLM Provider.
 * Connects to Google AI Studio v1beta API with zero heavy dependencies,
 * full structured JSON output support, streaming compatibility, and high reliability.
 */
export class GeminiLlmProvider implements LlmProvider {
  public readonly name = "google-gemini";
  private consecutiveFailures = 0;
  private circuitOpenUntil = 0;

  constructor(
    private readonly apiKey: string,
    public readonly defaultModel = "gemini-3-flash-preview",
    private readonly defaultTimeoutMs = 30_000,
    private readonly fallbackModel = "gemini-3.5-flash-lite",
  ) {}

  async complete(req: LlmCompletionRequest): Promise<LlmCompletionResponse> {
    if (Date.now() < this.circuitOpenUntil) {
      throw new DependencyUnavailableError("gemini-llm-provider");
    }

    const start = Date.now();
    const primaryModel =
      req.model && req.model.startsWith("gemini-") ? req.model : this.defaultModel;
    const timeoutMs = req.timeoutMs ?? this.defaultTimeoutMs;

    // Separate system message from conversation contents
    const systemInstruction = req.messages
      .filter((m) => m.role === "system")
      .map((m) => m.content)
      .join("\n\n");

    const contents = req.messages
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role === "user" ? "user" : "model",
        parts: [{ text: m.content }],
      }));

    for (let attempt = 0; attempt < 2; attempt++) {
      const model = attempt === 0 ? primaryModel : this.fallbackModel;
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${this.apiKey}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const body: Record<string, unknown> = {
          contents,
          generationConfig: {
            temperature: req.temperature ?? 0.1,
            maxOutputTokens: req.maxTokens ?? 1200,
            ...(req.jsonMode ? { responseMimeType: "application/json" } : {}),
          },
        };

        if (systemInstruction) {
          body.systemInstruction = {
            parts: [{ text: systemInstruction }],
          };
        }

        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: controller.signal,
        });

        clearTimeout(timer);

        if (!res.ok) {
          if (res.status >= 500 || res.status === 429) {
            if (attempt === 0) continue;
            this.recordFailure();
            throw new DependencyUnavailableError("gemini-llm-provider");
          }
          const errData = await res.text();
          throw new Error(`Gemini API error (HTTP ${res.status}): ${errData}`);
        }

        const data = (await res.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
            finishReason?: string;
          }>;
          usageMetadata?: {
            promptTokenCount?: number;
            candidatesTokenCount?: number;
            totalTokenCount?: number;
          };
        };

        const content =
          data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
        this.consecutiveFailures = 0;

        return {
          content,
          model,
          usage: {
            promptTokens: data.usageMetadata?.promptTokenCount ?? 0,
            completionTokens: data.usageMetadata?.candidatesTokenCount ?? 0,
            totalTokens: data.usageMetadata?.totalTokenCount ?? 0,
          },
          latencyMs: Date.now() - start,
        };
      } catch (err) {
        clearTimeout(timer);
        if (err instanceof DependencyUnavailableError) throw err;
        if (attempt === 1) {
          this.recordFailure();
          throw new DependencyUnavailableError("gemini-llm-provider");
        }
      }
    }

    throw new DependencyUnavailableError("gemini-llm-provider");
  }

  private recordFailure(): void {
    this.consecutiveFailures += 1;
    if (this.consecutiveFailures >= 5) {
      this.circuitOpenUntil = Date.now() + 60_000;
    }
  }
}

/**
 * Native Google Gemini text-embedding-004 Provider.
 * Generates 768-dimensional state-of-the-art academic embeddings.
 */
export class GeminiEmbeddingProvider implements EmbeddingProvider {
  public readonly name = "gemini-embedding";
  public readonly model: string;
  public readonly dimensions: number;

  constructor(
    private readonly apiKey: string,
    model = "gemini-embedding-001",
    dimensions = 768,
  ) {
    this.model = model;
    this.dimensions = dimensions;
  }

  async embedBatch(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:batchEmbedContents?key=${this.apiKey}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 35_000);

    try {
      const requests = texts.map((text) => ({
        model: `models/${this.model}`,
        content: { parts: [{ text }] },
        outputDimensionality: this.dimensions,
      }));

      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requests }),
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (!res.ok) {
        throw new DependencyUnavailableError("gemini-embedding-provider");
      }

      const data = (await res.json()) as {
        embeddings?: Array<{ values?: number[] }>;
      };

      return (data.embeddings ?? []).map((e) => e.values ?? []);
    } catch (err) {
      clearTimeout(timer);
      if (err instanceof DependencyUnavailableError) throw err;
      throw new DependencyUnavailableError("gemini-embedding-provider");
    }
  }
}
