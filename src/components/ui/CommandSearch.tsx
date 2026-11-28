"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, FileText, BarChart3, GitBranch, X, ArrowRight } from "lucide-react";

interface QuickPaper {
  id: string;
  title: string;
  venue?: string;
  status: string;
}

export function CommandSearch({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [papers, setPapers] = useState<QuickPaper[]>([]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setTimeout(() => inputRef.current?.focus(), 20);

    fetch("/api/papers")
      .then((r) => r.json())
      .then((d: { items?: QuickPaper[] }) => setPapers(d.items ?? []))
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && open) onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const filtered = papers.filter((p) =>
    p.title.toLowerCase().includes(query.toLowerCase().trim()),
  );

  function go(href: string) {
    onClose();
    router.push(href);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quick command search"
      className="fixed inset-0 z-[80] flex items-start justify-center pt-[12vh] px-4 bg-slate-950/60 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl bg-sl-surface border border-sl-border shadow-[var(--sl-shadow-md)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 h-13 border-b border-sl-border">
          <Search className="w-4 h-4 text-sl-muted shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to manuscript, Evidence Q&A, Insights, or Pipeline..."
            className="flex-1 bg-transparent text-sm text-sl-ink placeholder:text-sl-muted outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="p-1 rounded-md text-sl-muted hover:text-sl-ink hover:bg-sl-subtle cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 flex flex-col gap-1">
          <span className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-sl-muted">
            Manuscripts ({filtered.length})
          </span>
          {filtered.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => go(p.status === "READY" ? `/papers/${p.id}` : "/pipeline")}
              className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-left hover:bg-sl-subtle transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <FileText className="w-4 h-4 text-sl-primary shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-sm font-medium text-sl-ink truncate">{p.title}</div>
                  <div className="text-xs text-sl-muted">
                    {p.venue ?? "Manuscript"} · {p.status}
                  </div>
                </div>
              </div>
              <ArrowRight className="w-3.5 h-3.5 text-sl-muted shrink-0" aria-hidden="true" />
            </button>
          ))}

          <span className="px-2.5 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-sl-muted">
            Workspace Views
          </span>
          <button
            type="button"
            onClick={() => go("/insights")}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-sl-ink hover:bg-sl-subtle transition-colors cursor-pointer"
          >
            <BarChart3 className="w-4 h-4 text-sl-accent" aria-hidden="true" />
            <span>Structured Paper Insights</span>
          </button>
          <button
            type="button"
            onClick={() => go("/pipeline")}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-sl-ink hover:bg-sl-subtle transition-colors cursor-pointer"
          >
            <GitBranch className="w-4 h-4 text-sl-verified" aria-hidden="true" />
            <span>Ingestion Pipeline Monitor</span>
          </button>
        </div>
      </div>
    </div>
  );
}
