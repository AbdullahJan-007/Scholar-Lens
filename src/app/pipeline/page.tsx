"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import {
  CheckCircle2,
  RefreshCw,
  AlertTriangle,
  GitBranch,
  ShieldCheck,
} from "lucide-react";

interface PipelinePaper {
  id: string;
  title: string;
  status: string;
  stage: string;
  progress: number;
  parserUsed: string;
  pageCount: number;
  failureCode?: string;
  failureReason?: string;
  updatedAt: string;
}

export default function PipelineMonitorPage() {
  const [papers, setPapers] = useState<PipelinePaper[]>([]);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/papers");
    if (res.ok) {
      const d = (await res.json()) as { items: PipelinePaper[] };
      setPapers(d.items);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleRetry(paperId: string) {
    setRetryingId(paperId);
    try {
      await fetch(`/api/papers/${paperId}/reprocess`, { method: "POST" });
      await load();
    } finally {
      setRetryingId(null);
    }
  }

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
              Processing Status
            </p>
            <h1 className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-sl-ink">
              Paper Processing Monitor
            </h1>
            <p className="text-sm text-sl-muted">
              Track how your uploaded PDFs are read, organized into sections, and prepared for
              citation-verified Q&amp;A.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="verified">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              Auto OCR Ready
            </Badge>
          </div>
        </Card>

        {/* Simple Processing Steps Strip */}
        <Card className="p-4 rounded-2xl overflow-x-auto">
          <div className="flex items-center gap-2 min-w-max">
            {["Upload", "Validate PDF", "Extract Text / OCR", "Detect Sections", "Index & Verify"].map(
              (label, idx, arr) => (
                <div key={label} className="flex items-center gap-2">
                  <span className="px-3 py-1.5 rounded-lg bg-sl-subtle border border-sl-border text-xs font-semibold text-sl-ink">
                    {idx + 1}. {label}
                  </span>
                  {idx < arr.length - 1 && (
                    <span className="text-sl-muted" aria-hidden="true">
                      →
                    </span>
                  )}
                </div>
              ),
            )}
          </div>
        </Card>

        {/* Job Cards */}
        <section aria-label="Ingestion jobs" className="flex flex-col gap-4">
          {papers.map((p) => (
            <Card key={p.id} interactive className="p-5 flex flex-col gap-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <GitBranch className="w-4 h-4 text-sl-primary shrink-0" aria-hidden="true" />
                  <h2 className="font-[family-name:var(--font-display)] text-base font-bold text-sl-ink truncate">
                    {p.title}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="neutral" className="font-mono">
                    parser: {p.parserUsed}
                  </Badge>
                  {p.status === "READY" && (
                    <Badge tone="verified">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      READY
                    </Badge>
                  )}
                  {p.status === "PROCESSING" && (
                    <Badge tone="accent">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      {p.stage} ({Math.round(p.progress * 100)}%)
                    </Badge>
                  )}
                  {p.status === "FAILED" && (
                    <Badge tone="danger">
                      <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                      {p.failureCode ?? "FAILED"}
                    </Badge>
                  )}
                </div>
              </div>

              <div className="w-full bg-sl-subtle border border-sl-border rounded-full h-2 overflow-hidden">
                <div
                  className={`h-2 rounded-full transition-all ${
                    p.status === "FAILED"
                      ? "bg-sl-danger"
                      : p.status === "READY"
                        ? "bg-sl-verified-dot"
                        : "bg-sl-primary"
                  }`}
                  style={{ width: `${Math.max(8, Math.round(p.progress * 100))}%` }}
                />
              </div>

              {p.failureReason && (
                <p className="text-xs text-sl-on-danger-soft bg-sl-danger-soft border border-sl-danger/25 px-3 py-2 rounded-lg">
                  {p.failureReason}
                </p>
              )}

              <div className="flex items-center justify-between text-xs text-sl-muted">
                <span>
                  Stage: <strong className="font-mono text-sl-ink">{p.stage}</strong> · Pages:{" "}
                  <span className="tabular-nums">{p.pageCount}</span>
                </span>
                {p.status === "READY" && (
                  <Link
                    href={`/papers/${p.id}`}
                    className="text-sl-primary font-semibold hover:underline"
                  >
                    Inspect Evidence Q&amp;A →
                  </Link>
                )}
                {p.status === "FAILED" && (
                  <button
                    type="button"
                    disabled={retryingId === p.id}
                    onClick={() => void handleRetry(p.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sl-primary text-sl-on-primary hover:bg-sl-primary-hover text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${retryingId === p.id ? "animate-spin" : ""}`}
                      aria-hidden="true"
                    />
                    <span>{retryingId === p.id ? "Reprocessing..." : "Retry Ingestion"}</span>
                  </button>
                )}
              </div>
            </Card>
          ))}
        </section>
      </main>
    </div>
  );
}
