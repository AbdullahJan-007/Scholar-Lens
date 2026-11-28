"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { Sparkles, CheckCircle2, FileSearch, AlertCircle } from "lucide-react";

interface PaperSummaryOption {
  id: string;
  title: string;
  status: string;
  venue?: string;
}

interface Facet {
  title: string;
  text: string;
  insufficientEvidence: boolean;
  citations: Array<{
    marker: number;
    page: number;
    section: string;
    quote: string;
    matchScore: number;
  }>;
}

interface SummaryPayload {
  paperId: string;
  promptVersion: string;
  generatedAt: string;
  facets: Record<string, Facet>;
}

function InsightsContent() {
  const searchParams = useSearchParams();
  const initialPaperId = searchParams.get("paperId") ?? "";

  const [papers, setPapers] = useState<PaperSummaryOption[]>([]);
  const [selectedId, setSelectedId] = useState(initialPaperId);
  const [summary, setSummary] = useState<SummaryPayload | null>(null);
  const [loadingPapers, setLoadingPapers] = useState(true);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    async function loadPapers() {
      try {
        const res = await fetch("/api/papers?status=READY");
        if (res.ok) {
          const d = (await res.json()) as { items: PaperSummaryOption[] };
          setPapers(d.items);
          if (!initialPaperId && d.items[0]) {
            setSelectedId(d.items[0].id);
          }
        }
      } finally {
        setLoadingPapers(false);
      }
    }
    void loadPapers();
  }, [initialPaperId]);

  useEffect(() => {
    async function loadSummary() {
      if (!selectedId) return;
      setLoading(true);
      try {
        const res = await fetch(`/api/papers/${selectedId}/summary`, { method: "POST" });
        if (res.ok) {
          const d = (await res.json()) as { summary: SummaryPayload };
          setSummary(d.summary);
        }
      } finally {
        setLoading(false);
      }
    }
    void loadSummary();
  }, [selectedId]);

  return (
    <div className="min-h-screen flex flex-col bg-sl-bg">
      <AppHeader />

      <main
        id="main-content"
        className="flex-1 pt-24 pb-12 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto w-full flex flex-col gap-6"
      >
        <Card className="p-6 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-sl-primary">
              Paper Insights
            </p>
            <h1 className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-sl-ink">
              Structured Breakdown
            </h1>
            <p className="text-sm text-sl-muted">
              Problem, methodology, datasets, quantitative results, and limitations—each point
              verified against its source page.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {papers.length > 0 ? (
              <>
                <select
                  aria-label="Select manuscript"
                  value={selectedId}
                  onChange={(e) => setSelectedId(e.target.value)}
                  className="h-10 px-3.5 rounded-xl bg-sl-subtle border border-sl-border text-sm font-medium text-sl-ink outline-none focus:border-sl-primary min-w-[220px] max-w-xs cursor-pointer"
                >
                  {papers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
                <Link
                  href={`/papers/${selectedId}`}
                  className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-sl-primary text-sl-on-primary hover:bg-sl-primary-hover text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <FileSearch className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Open Q&amp;A</span>
                </Link>
              </>
            ) : !loadingPapers ? (
              <Link
                href="/library#drop-zone"
                className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-sl-primary text-sl-on-primary hover:bg-sl-primary-hover text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <span>Upload a Paper</span>
              </Link>
            ) : null}
          </div>
        </Card>

        {!loadingPapers && papers.length === 0 ? (
          <Card className="p-10 text-center text-sm text-sl-muted">
            No indexed papers yet. Upload a research PDF in your{" "}
            <Link href="/library" className="text-sl-primary font-semibold hover:underline">
              Library
            </Link>{" "}
            to generate citation-verified Structured Insights.
          </Card>
        ) : loading || !summary ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {[1, 2, 3, 4].map((n) => (
              <Card key={n} className="h-44 animate-pulse p-6">
                <div className="h-4 w-1/2 bg-sl-subtle rounded mb-3" />
                <div className="h-20 w-full bg-sl-subtle rounded" />
              </Card>
            ))}
          </div>
        ) : (
          <section aria-label="Structured facets" className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {Object.entries(summary.facets).map(([key, facet]) => (
              <Card key={key} interactive className="p-6 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h2 className="font-[family-name:var(--font-display)] text-base font-bold text-sl-ink flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-sl-primary shrink-0" aria-hidden="true" />
                      <span>{facet.title}</span>
                    </h2>
                    {facet.insufficientEvidence ? (
                      <Badge tone="danger">
                        <AlertCircle className="w-3 h-3" aria-hidden="true" />
                        Not stated
                      </Badge>
                    ) : (
                      <Badge tone="verified">
                        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                        Verified
                      </Badge>
                    )}
                  </div>
                  <p className="text-sm leading-relaxed text-sl-muted">{facet.text}</p>
                </div>

                {facet.citations.length > 0 && (
                  <div className="pt-3 border-t border-sl-border flex flex-col gap-2">
                    {facet.citations.map((c) => (
                      <div
                        key={c.marker}
                        className="p-3 rounded-lg bg-sl-subtle border border-sl-border text-xs text-sl-muted leading-relaxed"
                      >
                        <span className="font-semibold text-sl-primary mr-1.5">
                          [{c.marker}] Page {c.page} · {c.section}:
                        </span>
                        &ldquo;{c.quote}&rdquo;
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            ))}
          </section>
        )}
      </main>
    </div>
  );
}

export default function InsightsPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-sl-bg" />}>
      <InsightsContent />
    </Suspense>
  );
}
