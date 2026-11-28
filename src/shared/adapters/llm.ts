import { DependencyUnavailableError } from "../errors";

export interface LlmMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LlmCompletionRequest {
  model: string;
  messages: LlmMessage[];
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  timeoutMs?: number;
}

export interface LlmTokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface LlmCompletionResponse {
  content: string;
  model: string;
  usage: LlmTokenUsage;
  latencyMs: number;
}

export interface LlmProvider {
  readonly name: string;
  complete(req: LlmCompletionRequest): Promise<LlmCompletionResponse>;
}

/**
 * ARCH-05: OpenAI-compatible LLM adapter with timeout, single retry, and circuit breaker.
 */
export class OpenAiCompatibleLlmProvider implements LlmProvider {
  public readonly name = "openai-compatible";
  private consecutiveFailures = 0;
  private circuitOpenUntil = 0;

  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
    private readonly defaultTimeoutMs = 30_000,
  ) {}

  async complete(req: LlmCompletionRequest): Promise<LlmCompletionResponse> {
    if (Date.now() < this.circuitOpenUntil) {
      throw new DependencyUnavailableError("llm-provider");
    }

    const start = Date.now();
    const timeoutMs = req.timeoutMs ?? this.defaultTimeoutMs;

    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const res = await fetch(`${this.baseUrl.replace(/\/$/, "")}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${this.apiKey}`,
          },
          body: JSON.stringify({
            model: req.model,
            messages: req.messages,
            temperature: req.temperature ?? 0.1,
            max_tokens: req.maxTokens ?? 800,
            ...(req.jsonMode ? { response_format: { type: "json_object" } } : {}),
          }),
          signal: controller.signal,
        });

        clearTimeout(timer);

        if (!res.ok) {
          if (res.status >= 500 || res.status === 429) {
            if (attempt === 0) continue;
            this.recordFailure();
            throw new DependencyUnavailableError("llm-provider");
          }
          throw new Error(`LLM provider returned HTTP ${res.status}`);
        }

        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
          model?: string;
          usage?: {
            prompt_tokens?: number;
            completion_tokens?: number;
            total_tokens?: number;
          };
        };

        const content = data.choices?.[0]?.message?.content ?? "";
        this.consecutiveFailures = 0;

        return {
          content,
          model: data.model ?? req.model,
          usage: {
            promptTokens: data.usage?.prompt_tokens ?? 0,
            completionTokens: data.usage?.completion_tokens ?? 0,
            totalTokens: data.usage?.total_tokens ?? 0,
          },
          latencyMs: Date.now() - start,
        };
      } catch (err) {
        clearTimeout(timer);
        if (err instanceof DependencyUnavailableError) throw err;
        if (attempt === 1) {
          this.recordFailure();
          throw new DependencyUnavailableError("llm-provider");
        }
      }
    }

    throw new DependencyUnavailableError("llm-provider");
  }

  private recordFailure(): void {
    this.consecutiveFailures += 1;
    if (this.consecutiveFailures >= 5) {
      this.circuitOpenUntil = Date.now() + 60_000;
    }
  }
}

/**
 * Deterministic extractive LLM provider for offline dev, demo, and automated tests.
 * Reads <chunk ref="C#"> blocks and <question> from the prompt, selects matching sentences
 * verbatim, and emits strict ScholarLens JSON so the real citation validator exercises every path.
 */
export class DeterministicGroundedLlmProvider implements LlmProvider {
  public readonly name = "deterministic-grounded";

  async complete(req: LlmCompletionRequest): Promise<LlmCompletionResponse> {
    const start = Date.now();
    const userMsg = req.messages.find((m) => m.role === "user")?.content ?? "";

    // Query rewrite mode (non-JSON)
    if (!req.jsonMode) {
      const qMatch = userMsg.match(/Latest question:\s*(.+)/i);
      const rewritten = (qMatch?.[1] ?? userMsg).trim();
      return {
        content: rewritten,
        model: "deterministic-rewrite",
        usage: { promptTokens: 40, completionTokens: 12, totalTokens: 52 },
        latencyMs: Date.now() - start,
      };
    }

    const questionMatch = userMsg.match(/<question>([\s\S]*?)<\/question>/i);
    const question = (questionMatch?.[1] ?? "").trim();
    const chunkRegex = /<chunk\s+ref="(C\d+)"[^>]*>([\s\S]*?)<\/chunk>/gi;
    const chunks: Array<{ ref: string; text: string }> = [];
    let match: RegExpExecArray | null;
    while ((match = chunkRegex.exec(userMsg)) !== null) {
      if (match[1] && match[2]) {
        chunks.push({ ref: match[1], text: match[2].trim() });
      }
    }

    const qTokens = tokenizeForMatch(question);
    const scoredSentences: Array<{ ref: string; sentence: string; score: number }> = [];

    for (const chunk of chunks) {
      const sentences = chunk.text
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 20);

      for (const sentence of sentences) {
        const sTokens = tokenizeForMatch(sentence);
        let overlap = 0;
        for (const tok of qTokens) {
          if (sTokens.has(tok)) overlap += 1;
        }
        const score = qTokens.size > 0 ? overlap / qTokens.size : 0;
        if (score > 0) {
          scoredSentences.push({ ref: chunk.ref, sentence, score });
        }
      }
    }

    scoredSentences.sort((a, b) => b.score - a.score);
    const top = scoredSentences.slice(0, 2);

    if (top.length === 0 || (top[0]?.score ?? 0) < 0.15) {
      return {
        content: JSON.stringify({
          insufficientEvidence: true,
          answer: "Insufficient evidence in the provided document(s).",
          claims: [],
        }),
        model: "deterministic-grounded",
        usage: { promptTokens: 280, completionTokens: 32, totalTokens: 312 },
        latencyMs: Date.now() - start,
      };
    }

    const claims = top.map((item) => {
      const quoteWords = item.sentence.split(/\s+/).slice(0, 38).join(" ");
      return {
        text: item.sentence,
        citations: [{ ref: item.ref, quote: quoteWords }],
      };
    });

    const answer = claims.map((c) => `${c.text} [${c.citations[0]?.ref}]`).join(" ");

    return {
      content: JSON.stringify({
        insufficientEvidence: false,
        answer,
        claims,
      }),
      model: "deterministic-grounded",
      usage: { promptTokens: 420, completionTokens: 110, totalTokens: 530 },
      latencyMs: Date.now() - start,
    };
  }
}

const STOP_WORDS = new Set([
  "the", "and", "for", "that", "this", "with", "from", "what", "which",
  "does", "did", "paper", "study", "authors", "their", "are", "was", "were",
  "how", "can", "into", "about", "used", "using", "have", "has", "been",
]);

function tokenizeForMatch(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length > 2 && !STOP_WORDS.has(t)),
  );
}
