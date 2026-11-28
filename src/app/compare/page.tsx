"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
  Check,
  Sparkles,
  Copy,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Lightbulb,
  FileSearch,
} from "lucide-react";
import {
  extractErrorMessage,
  handleUnauthorized,
  safeJson,
  type ApiErrorBody,
} from "@/components/apiHelpers";

interface ReadyPaperOption {
  id: string;
  title: string;
  authors: string[];
  year?: number;
  venue?: string;
  category: string;
}

interface ComparisonCell {
  paperId: string;
  paperTitle: string;
  summary: string;
  insufficientEvidence: boolean;
  citations: Array<{ page: number; section: string; quote: string }>;
}

interface ComparisonPayload {
  generatedAt: string;
  focusQuestion?: string;
  papers: Array<{ id: string; title: string; year?: number; venue?: string }>;
  matrix: Array<{ dimension: string; cells: ComparisonCell[] }>;
  executiveSynthesis: string;
  researchGaps: string[];
  latencyMs: number;
}

export default function ComparePage() {
  const [papers, setPapers] = useState<ReadyPaperOption[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [focusQuestion, setFocusQuestion] = useState("");
  const [loadingPapers, setLoadingPapers] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [comparing, setComparing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<ComparisonPayload | null>(null);
  const [copiedMd, setCopiedMd] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch("/api/papers?status=READY");
        if (res.status === 401) {
          await handleUnauthorized("/compare");
          return;
        }
        const data = await safeJson<{ items?: ReadyPaperOption[] } & ApiErrorBody>(res);
        if (!res.ok) {
          setLoadError(extractErrorMessage(data, "Unable to load papers for comparison."));
          return;
        }
        const items = data.items ?? [];
        setPapers(items);
        if (items.length >= 2) {
          setSelectedIds([items[0]!.id, items[1]!.id]);
        }
      } catch {
        setLoadError("Network error while loading your papers.");
      } finally {
        setLoadingPapers(false);
      }
    }
    void load();
  }, []);

  function togglePaper(id: string) {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= 5) return prev;
      return [...prev, id];
    });
  }

  async function handleCompare(e: React.FormEvent) {
    e.preventDefault();
    if (selectedIds.length < 2) {
      setErrorMsg("Please select at least 2 indexed papers to compare.");
      return;
    }

    setErrorMsg(null);
    setComparing(true);
    try {
      const res = await fetch("/api/papers/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paperIds: selectedIds,
          ...(focusQuestion.trim() ? { focusQuestion: focusQuestion.trim() } : {}),
        }),
      });
      if (res.status === 401) {
        await handleUnauthorized("/compare");
        return;
      }
      const data = await safeJson<{ comparison?: ComparisonPayload } & ApiErrorBody>(res);
      if (!res.ok || !data.comparison) {
        setErrorMsg(extractErrorMessage(data, "Comparison failed. Please try again."));
      } else {
        setResult(data.comparison);
      }
    } catch {
      setErrorMsg("Network error while running multi-paper comparison.");
    } finally {
      setComparing(false);
    }
  }

  async function handleCopyMarkdown() {
    if (!result) return;
    const esc = (s: string) => s.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
    const header = `| Dimension | ${result.papers.map((p) => esc(p.title)).join(" | ")} |`;
    const sep = `| --- | ${result.papers.map(() => "---").join(" | ")} |`;
    const rows = result.matrix.map((row) => {
      const cells = row.cells.map((c) => {
        const citeStr =
          c.citations.length > 0
            ? ` (${c.citations.map((ct) => `p.${ct.page}`).join(", ")})`
            : "";
        return `${esc(c.summary)}${citeStr}`;
      });
      return `| **${esc(row.dimension)}** | ${cells.join(" | ")} |`;
    });

    const md = [
      "# ScholarLens Literature Comparison Matrix",
      "",
      header,
      sep,
      ...rows,
      "",
      "## Executive Synthesis",
      result.executiveSynthesis,
      "",
      "## Identified Research Gaps",
      ...result.researchGaps.map((g) => `- ${g}`),
    ].join("\n");

    try {
      await navigator.clipboard.writeText(md);
      setCopiedMd(true);
      setTimeout(() => setCopiedMd(false), 2500);
    } catch {
      setErrorMsg("Unable to copy to clipboard. Please check browser clipboard permissions.");
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-sl-bg">
      <AppHeader />

      <main
        id="main-content"
        className="flex-1 pt-24 pb-14 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full flex flex-col gap-6"
      >
        {/* Header Card */}
        <Card className="p-6 rounded-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-sl-primary">
              Multi-Paper Comparison
            </p>
            <h1 className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-sl-ink">
              Compare Research Papers Side-by-Side
            </h1>
            <p className="text-sm text-sl-muted max-w-2xl">
              Select 2 to 5 papers to compare methodology, datasets, results, and open research gaps
              with verified page citations.
            </p>
          </div>

          {result && (
            <Button variant="secondary" size="sm" onClick={handleCopyMarkdown}>
              {copiedMd ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" aria-hidden="true" />
                  <span>Copied Markdown Table</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" aria-hidden="true" />
                  <span>Export Markdown</span>
                </>
              )}
            </Button>
          )}
        </Card>

        {/* Paper Selection + Focus Prompt */}
        <Card className="p-6 flex flex-col gap-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-[family-name:var(--font-display)] text-sm font-bold text-sl-ink">
              1. Choose Manuscripts ({selectedIds.length}/5 selected)
            </h2>
            <span className="text-xs text-sl-muted">Only READY papers can be compared</span>
          </div>

          {loadingPapers ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-24 rounded-xl bg-sl-subtle animate-pulse" />
              ))}
            </div>
          ) : loadError ? (
            <div
              role="alert"
              className="flex items-center gap-2 p-4 rounded-xl bg-sl-danger-soft border border-sl-danger/25 text-xs font-medium text-sl-on-danger-soft"
            >
              <AlertCircle className="w-4 h-4 text-sl-danger shrink-0" aria-hidden="true" />
              <span>{loadError}</span>
            </div>
          ) : papers.length < 2 ? (
            <div className="p-6 rounded-xl bg-sl-subtle border border-sl-border text-center text-sm text-sl-muted">
              Upload at least 2 research papers in your{" "}
              <Link href="/library" className="text-sl-primary font-semibold hover:underline">
                Library
              </Link>{" "}
              to run a side-by-side comparison.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {papers.map((paper) => {
                const selected = selectedIds.includes(paper.id);
                const maxReached = !selected && selectedIds.length >= 5;
                return (
                  <button
                    key={paper.id}
                    type="button"
                    disabled={maxReached}
                    title={maxReached ? "Maximum 5 papers can be compared at once" : undefined}
                    onClick={() => togglePaper(paper.id)}
                    aria-pressed={selected}
                    className={`text-left p-4 rounded-xl border transition-all flex items-start gap-3 ${
                      selected
                        ? "bg-sl-primary-soft/50 border-sl-primary shadow-[var(--sl-shadow-sm)] cursor-pointer"
                        : maxReached
                          ? "bg-sl-subtle border-sl-border opacity-55 cursor-not-allowed"
                          : "bg-sl-subtle border-sl-border hover:border-sl-border-strong cursor-pointer"
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                        selected
                          ? "bg-sl-primary border-sl-primary text-white"
                          : "bg-sl-surface border-sl-border-strong"
                      }`}
                    >
                      {selected && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-sl-ink line-clamp-2 leading-snug">
                        {paper.title}
                      </p>
                      <p className="text-[11px] text-sl-muted mt-1 truncate">
                        {paper.venue ?? paper.category}
                        {paper.year ? ` · ${paper.year}` : ""}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <form onSubmit={handleCompare} className="flex flex-col sm:flex-row gap-3 pt-2 border-t border-sl-border">
            <input
              type="text"
              maxLength={400}
              value={focusQuestion}
              onChange={(e) => setFocusQuestion(e.target.value)}
              aria-label="Optional custom comparison focus"
              placeholder="Optional custom focus (e.g., Compare training cost, latency, and scaling limits)"
              className="flex-1 h-10 px-3.5 rounded-lg bg-sl-subtle border border-sl-border text-sm text-sl-ink outline-none focus:border-sl-primary"
            />
            <Button
              type="submit"
              variant="primary"
              disabled={comparing || selectedIds.length < 2}
              className="h-10 px-5 whitespace-nowrap"
            >
              {comparing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Synthesizing Matrix...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  <span>Compare Selected ({selectedIds.length})</span>
                </>
              )}
            </Button>
          </form>

          {errorMsg && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}
        </Card>

        {/* Results: Comparison Matrix + Synthesis + Gaps */}
        {result && (
          <>
            <Card className="overflow-hidden">
              <div className="px-6 py-4 border-b border-sl-border flex items-center justify-between gap-2">
                <h2 className="font-[family-name:var(--font-display)] text-base font-bold text-sl-ink">
                  Side-by-Side Evidence Matrix
                </h2>
                <span className="font-mono text-xs text-sl-muted">
                  Verified in {(result.latencyMs / 1000).toFixed(1)}s
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[720px]">
                  <thead>
                    <tr className="bg-sl-subtle border-b border-sl-border">
                      <th className="p-4 text-xs font-bold uppercase tracking-wider text-sl-muted w-48">
                        Dimension
                      </th>
                      {result.papers.map((p) => (
                        <th key={p.id} className="p-4 text-xs font-bold text-sl-ink align-top">
                          <Link
                            href={`/papers/${p.id}`}
                            className="hover:text-sl-primary transition-colors inline-flex items-center gap-1.5"
                          >
                            <span>{p.title}</span>
                            <FileSearch className="w-3.5 h-3.5 shrink-0 text-sl-muted" aria-hidden="true" />
                          </Link>
                          {p.venue && (
                            <span className="block text-[11px] font-normal text-sl-muted mt-0.5">
                              {p.venue}
                              {p.year ? ` · ${p.year}` : ""}
                            </span>
                          )}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sl-border">
                    {result.matrix.map((row) => (
                      <tr key={row.dimension} className="align-top">
                        <td className="p-4 text-xs font-bold text-sl-ink bg-sl-subtle/40">
                          {row.dimension}
                        </td>
                        {row.cells.map((cell) => (
                          <td key={cell.paperId} className="p-4 text-xs text-sl-muted leading-relaxed">
                            <p className={cell.insufficientEvidence ? "italic text-sl-muted" : "text-sl-ink"}>
                              {cell.summary}
                            </p>
                            {cell.citations.length > 0 && (
                              <div className="mt-2.5 flex flex-wrap gap-1.5">
                                {cell.citations.map((ct, idx) => (
                                  <span
                                    key={idx}
                                    title={ct.quote}
                                    className="inline-flex items-center px-2 py-0.5 rounded-md bg-sl-primary-soft text-sl-primary text-[11px] font-semibold"
                                  >
                                    Page {ct.page} · {ct.section}
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <Card className="p-6 flex flex-col gap-3">
                <h2 className="font-[family-name:var(--font-display)] text-base font-bold text-sl-ink flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-sl-primary" aria-hidden="true" />
                  <span>Executive Literature Synthesis</span>
                </h2>
                <p className="text-sm text-sl-muted leading-relaxed">{result.executiveSynthesis}</p>
              </Card>

              <Card className="p-6 flex flex-col gap-3">
                <h2 className="font-[family-name:var(--font-display)] text-base font-bold text-sl-ink flex items-center gap-2">
                  <Lightbulb className="w-4 h-4 text-amber-500" aria-hidden="true" />
                  <span>Identified Research Gaps</span>
                </h2>
                <ul className="flex flex-col gap-2 text-sm text-sl-muted">
                  {result.researchGaps.map((gap, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="font-mono text-xs font-bold text-sl-primary mt-0.5">
                        {String(idx + 1).padStart(2, "0")}.
                      </span>
                      <span>{gap}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
