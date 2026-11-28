"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Send,
  ShieldCheck,
  AlertCircle,
  BookOpen,
  ArrowLeft,
  Sparkles,
  FileText,
  CheckCircle2,
  ThumbsUp,
  ThumbsDown,
  Quote,
  FileCode2,
  Eye,
} from "lucide-react";
import { formatApa, formatBibtex } from "@/shared/citations";

interface ChunkView {
  id: string;
  sectionTitle: string;
  pageStart: number;
  pageEnd: number;
  content: string;
}

interface PaperDetail {
  id: string;
  title: string;
  authors: string[];
  year?: number;
  venue?: string;
  doi?: string;
  pageCount: number;
  status: string;
}

interface VerifiedCitation {
  marker: number;
  chunkId: string;
  page: number;
  section: string;
  quote: string;
  matchScore: number;
  verified: true;
}

interface ChatMessage {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  citations: VerifiedCitation[];
  confidence?: "HIGH" | "MEDIUM" | "LOW" | "NONE";
  insufficientEvidence?: boolean;
  latencyMs?: number;
  feedbackRating?: "UP" | "DOWN";
}

const SAMPLE_QUESTIONS = [
  "What datasets and evaluation metrics did this paper use?",
  "What model architecture or methodology is proposed?",
  "What limitations or future work do the authors discuss?",
  "Who won the 2018 FIFA World Cup? (Tests explicit refusal)",
];

export default function EvidenceQaPage() {
  const params = useParams<{ id: string }>();
  const paperId = params.id;

  const [paper, setPaper] = useState<PaperDetail | null>(null);
  const [chunks, setChunks] = useState<ChunkView[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [activeChunkId, setActiveChunkId] = useState<string | null>(null);
  const [activeQuote, setActiveQuote] = useState<string | null>(null);
  const [viewerMode, setViewerMode] = useState<"chunks" | "pdf">("chunks");
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfPage, setPdfPage] = useState<number>(1);
  const [copiedCite, setCopiedCite] = useState<"bibtex" | "apa" | null>(null);

  useEffect(() => {
    async function load() {
      const [pRes, mRes, pdfRes] = await Promise.all([
        fetch(`/api/papers/${paperId}`),
        fetch(`/api/chats/${paperId}/messages`),
        fetch(`/api/papers/${paperId}/pdf-url`),
      ]);
      if (pRes.ok) {
        const d = (await pRes.json()) as { paper: PaperDetail; chunks: ChunkView[] };
        setPaper(d.paper);
        setChunks(d.chunks);
        if (d.chunks[0]) setActiveChunkId(d.chunks[0].id);
      }
      if (mRes.ok) {
        const d = (await mRes.json()) as { messages: ChatMessage[] };
        setMessages(d.messages);
      }
      if (pdfRes.ok) {
        const d = (await pdfRes.json()) as { available: boolean; url: string | null };
        if (d.available && d.url) setPdfUrl(d.url);
      }
    }
    void load();
  }, [paperId]);

  async function handleCopyCitation(kind: "bibtex" | "apa") {
    if (!paper) return;
    const text = kind === "bibtex" ? formatBibtex(paper) : formatApa(paper);
    await navigator.clipboard.writeText(text);
    setCopiedCite(kind);
    setTimeout(() => setCopiedCite(null), 2000);
  }

  async function handleFeedback(messageId: string, rating: "UP" | "DOWN") {
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, feedbackRating: rating } : m)),
    );
    await fetch(`/api/chats/${paperId}/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messageId, rating }),
    }).catch(() => {});
  }

  async function handleAsk(qText = question) {
    const trimmed = qText.trim();
    if (!trimmed || asking) return;
    setAsking(true);
    setQuestion("");

    const optimisticUser: ChatMessage = {
      id: `tmp_${Date.now()}`,
      role: "USER",
      content: trimmed,
      citations: [],
    };
    setMessages((prev) => [...prev, optimisticUser]);

    try {
      const res = await fetch(`/api/chats/${paperId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: trimmed }),
      });
      const data = (await res.json()) as {
        messageId?: string;
        answer?: string;
        confidence?: ChatMessage["confidence"];
        insufficientEvidence?: boolean;
        citations?: VerifiedCitation[];
        usage?: { latencyMs: number };
        title?: string;
      };

      const assistantMsg: ChatMessage = {
        id: data.messageId ?? `err_${Date.now()}`,
        role: "ASSISTANT",
        content: res.ok
          ? (data.answer ?? "Insufficient evidence in the provided document(s).")
          : (data.title ?? "Could not process question."),
        citations: data.citations ?? [],
        confidence: data.confidence ?? "NONE",
        insufficientEvidence: data.insufficientEvidence ?? !res.ok,
        latencyMs: data.usage?.latencyMs,
      };
      setMessages((prev) => [...prev, assistantMsg]);

      if (assistantMsg.citations[0]) {
        setActiveChunkId(assistantMsg.citations[0].chunkId);
        setActiveQuote(assistantMsg.citations[0].quote);
      }
    } finally {
      setAsking(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-sl-bg">
      <AppHeader />

      <main id="main-content" className="pt-16 flex-1 flex flex-col">
        {/* Document Context Sub-header */}
        <div className="bg-sl-surface border-b border-sl-border px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/library"
              aria-label="Back to paper library"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-sl-subtle border border-sl-border hover:bg-sl-hover text-sl-muted hover:text-sl-ink transition-colors shrink-0"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            </Link>
            <div className="min-w-0">
              <h1 className="font-[family-name:var(--font-display)] text-base font-bold text-sl-ink truncate">
                {paper?.title ?? "Loading manuscript..."}
              </h1>
              <p className="text-xs text-sl-muted truncate">
                {paper?.authors.join(", ")} {paper?.venue ? `• ${paper.venue}` : ""}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {paper && (
              <>
                <button
                  type="button"
                  onClick={() => void handleCopyCitation("bibtex")}
                  className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-sl-subtle border border-sl-border hover:bg-sl-hover text-xs font-semibold text-sl-ink transition-colors cursor-pointer"
                >
                  <FileCode2 className="w-3.5 h-3.5 text-sl-primary" aria-hidden="true" />
                  <span>{copiedCite === "bibtex" ? "Copied BibTeX!" : "BibTeX"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyCitation("apa")}
                  className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-sl-subtle border border-sl-border hover:bg-sl-hover text-xs font-semibold text-sl-ink transition-colors cursor-pointer"
                >
                  <Quote className="w-3.5 h-3.5 text-sl-primary" aria-hidden="true" />
                  <span>{copiedCite === "apa" ? "Copied APA!" : "APA"}</span>
                </button>
              </>
            )}
            <Badge tone="verified">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              Strict Citation Verification
            </Badge>
            <Link
              href={`/insights?paperId=${paperId}`}
              className="inline-flex items-center h-8 px-3 rounded-lg bg-sl-subtle border border-sl-border hover:bg-sl-hover text-xs font-semibold text-sl-ink transition-colors"
            >
              Structured Insights
            </Link>
          </div>
        </div>

        {/* Split-Pane Evidence Workspace */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-[calc(100vh-8rem)]">
          {/* Left Pane: Canonical Document Chunks OR Original PDF Viewer */}
          <section
            aria-label="Document source viewer"
            className="lg:col-span-6 border-b lg:border-b-0 lg:border-r border-sl-border bg-sl-bg p-5 overflow-y-auto max-h-[calc(100vh-8rem)] flex flex-col"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-sl-surface border border-sl-border">
                <button
                  type="button"
                  onClick={() => setViewerMode("chunks")}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    viewerMode === "chunks"
                      ? "bg-sl-primary text-sl-on-primary"
                      : "text-sl-muted hover:text-sl-ink"
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Verified Chunks ({chunks.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewerMode("pdf")}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    viewerMode === "pdf"
                      ? "bg-sl-primary text-sl-on-primary"
                      : "text-sl-muted hover:text-sl-ink"
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Original PDF</span>
                </button>
              </div>
              {activeQuote && viewerMode === "chunks" && (
                <Badge tone="verified">Highlighting cited quote</Badge>
              )}
              {viewerMode === "pdf" && (
                <Badge tone="neutral" className="font-mono">
                  Page {pdfPage}
                </Badge>
              )}
            </div>

            {viewerMode === "pdf" ? (
              pdfUrl ? (
                <iframe
                  title={paper?.title ?? "Original PDF"}
                  src={`${pdfUrl}#page=${pdfPage}`}
                  className="w-full flex-1 min-h-[600px] rounded-xl border border-sl-border bg-sl-surface"
                />
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-center p-8 rounded-xl border border-dashed border-sl-border bg-sl-surface text-sm text-sl-muted gap-2">
                  <FileText className="w-8 h-8 text-sl-muted" aria-hidden="true" />
                  <p className="font-semibold text-sl-ink">Original PDF Preview Unavailable</p>
                  <p className="text-xs max-w-sm">
                    Seeded demo papers store structured text chunks only. Upload your own PDF to
                    preview the full formatted document side-by-side here.
                  </p>
                </div>
              )
            ) : (
              <div className="flex flex-col gap-3 max-w-[70ch]">
              {chunks.map((chunk) => {
                const isSelected = chunk.id === activeChunkId;
                return (
                  <button
                    key={chunk.id}
                    id={chunk.id}
                    type="button"
                    onClick={() => {
                      setActiveChunkId(chunk.id);
                      setActiveQuote(null);
                    }}
                    className={`w-full text-left p-4 rounded-xl bg-sl-surface transition-colors cursor-pointer border ${
                      isSelected
                        ? "border-sl-primary ring-2 ring-sl-primary/20 shadow-[var(--sl-shadow-sm)]"
                        : "border-sl-border hover:border-sl-border-strong"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sl-primary">
                        <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                        {chunk.sectionTitle}
                      </span>
                      <Badge tone="neutral" className="font-mono">
                        p.{chunk.pageStart}
                      </Badge>
                    </div>
                    <p className="text-sm leading-relaxed text-sl-muted">{chunk.content}</p>
                    {isSelected && activeQuote && (
                      <div className="mt-3 p-3 rounded-lg bg-sl-verified-soft border-l-2 border-sl-verified text-xs text-sl-verified">
                        <strong className="block mb-0.5">Verified Quoted Evidence</strong>
                        &ldquo;{activeQuote}&rdquo;
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
            )}
          </section>

          {/* Right Pane: Citation-Grounded Q&A */}
          <section
            aria-label="Evidence Q&A chat"
            className="lg:col-span-6 flex flex-col bg-sl-surface max-h-[calc(100vh-8rem)]"
          >
            <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-4" aria-live="polite">
              {messages.length === 0 && (
                <div className="my-auto max-w-md mx-auto text-center flex flex-col items-center gap-3 py-8">
                  <div className="w-12 h-12 rounded-2xl bg-sl-primary-soft text-sl-primary flex items-center justify-center">
                    <Sparkles className="w-6 h-6" aria-hidden="true" />
                  </div>
                  <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-sl-ink">
                    Ask an Evidence-Grounded Question
                  </h2>
                  <p className="text-xs text-sl-muted leading-relaxed">
                    Every claim is verified against retrieved chunks from this manuscript.
                    Unanswerable questions trigger an explicit refusal.
                  </p>
                  <div className="flex flex-col gap-2 w-full mt-2">
                    {SAMPLE_QUESTIONS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => void handleAsk(q)}
                        className="text-left px-3.5 py-2.5 rounded-lg bg-sl-subtle border border-sl-border hover:border-sl-primary/50 hover:bg-sl-hover text-xs font-medium text-sl-ink transition-colors cursor-pointer"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col gap-2 ${
                    msg.role === "USER" ? "items-end" : "items-start"
                  }`}
                >
                  <div
                    className={`max-w-[92%] rounded-xl p-4 text-sm leading-relaxed border ${
                      msg.role === "USER"
                        ? "bg-sl-primary text-sl-on-primary border-sl-primary"
                        : msg.insufficientEvidence
                          ? "bg-sl-danger-soft text-sl-on-danger-soft border-sl-danger/25"
                          : "bg-sl-subtle text-sl-ink border-sl-border"
                    }`}
                  >
                    {msg.role === "ASSISTANT" && (
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-[11px] font-semibold">
                        {msg.insufficientEvidence ? (
                          <span className="inline-flex items-center gap-1 text-sl-danger">
                            <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                            INSUFFICIENT EVIDENCE — EXPLICIT REFUSAL
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-sl-verified">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            VERIFIED · CONFIDENCE: {msg.confidence}
                          </span>
                        )}
                        {msg.latencyMs !== undefined && (
                          <span className="text-sl-muted font-mono tabular-nums">
                            {msg.latencyMs}ms
                          </span>
                        )}
                      </div>
                    )}

                    <p>{msg.content}</p>

                    {msg.citations.length > 0 && (
                      <div className="mt-3 pt-3 border-t border-sl-border flex flex-col gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-sl-muted">
                          Verified Citations (click to highlight source)
                        </span>
                        <div className="flex flex-wrap gap-2">
                          {msg.citations.map((cit) => (
                            <button
                              key={`${msg.id}_${cit.marker}`}
                              type="button"
                              onClick={() => {
                                setActiveChunkId(cit.chunkId);
                                setActiveQuote(cit.quote);
                                setPdfPage(cit.page);
                                if (viewerMode === "chunks") {
                                  document
                                    .getElementById(cit.chunkId)
                                    ?.scrollIntoView({ behavior: "smooth", block: "center" });
                                }
                              }}
                              className="text-left px-2.5 py-1.5 rounded-lg bg-sl-surface hover:bg-sl-primary-soft border border-sl-border hover:border-sl-primary/50 text-xs transition-colors cursor-pointer"
                            >
                              <span className="font-mono font-bold text-sl-primary mr-1.5">
                                [{cit.marker}]
                              </span>
                              <span className="font-semibold text-sl-ink">
                                p.{cit.page} · {cit.section}
                              </span>
                              <span className="ml-1.5 text-[10px] text-sl-verified font-mono tabular-nums">
                                ({Math.round(cit.matchScore * 100)}%)
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {msg.role === "ASSISTANT" && (
                      <div className="mt-3 pt-2.5 border-t border-sl-border/60 flex items-center justify-between text-[11px] text-sl-muted">
                        <span>Was this evidence helpful?</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleFeedback(msg.id, "UP")}
                            aria-label="Mark answer helpful"
                            className={`p-1 rounded-md border transition-colors cursor-pointer ${
                              msg.feedbackRating === "UP"
                                ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-300"
                                : "border-transparent hover:bg-sl-surface text-sl-muted hover:text-sl-ink"
                            }`}
                          >
                            <ThumbsUp className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleFeedback(msg.id, "DOWN")}
                            aria-label="Mark answer unhelpful"
                            className={`p-1 rounded-md border transition-colors cursor-pointer ${
                              msg.feedbackRating === "DOWN"
                                ? "bg-rose-500/15 border-rose-500/40 text-rose-600 dark:text-rose-300"
                                : "border-transparent hover:bg-sl-surface text-sl-muted hover:text-sl-ink"
                            }`}
                          >
                            <ThumbsDown className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Prompt Input Footer */}
            <div className="p-4 border-t border-sl-border bg-sl-surface">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleAsk();
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  disabled={asking}
                  aria-label="Ask a question about this paper"
                  placeholder="Ask about methodology, datasets, metrics, or limitations..."
                  className="flex-1 h-11 px-4 rounded-lg bg-sl-subtle border border-sl-border focus:border-sl-primary text-sm text-sl-ink placeholder:text-sl-muted outline-none transition-colors"
                />
                <Button type="submit" variant="primary" disabled={asking || !question.trim()} className="h-11">
                  <Send className="w-4 h-4" aria-hidden="true" />
                  <span>{asking ? "Verifying..." : "Ask"}</span>
                </Button>
              </form>
              <p className="text-[11px] text-sl-muted mt-2">
                AI-generated strictly from your uploaded paper. Verify citations before academic
                submission.
              </p>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
