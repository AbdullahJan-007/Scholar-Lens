"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  FileText,
  BarChart3,
  GitBranch,
  BookOpen,
  Scale,
  X,
  ArrowRight,
} from "lucide-react";
import { handleUnauthorized, safeJson } from "@/components/apiHelpers";

interface QuickPaper {
  id: string;
  title: string;
  venue?: string;
  status: string;
}

const WORKSPACE_VIEWS = [
  { href: "/library", label: "Paper Library", icon: BookOpen, color: "text-sl-primary" },
  { href: "/compare", label: "Compare Papers Side-by-Side", icon: Scale, color: "text-sl-primary" },
  { href: "/insights", label: "Structured Paper Insights", icon: BarChart3, color: "text-sl-accent" },
  { href: "/pipeline", label: "Ingestion Pipeline Monitor", icon: GitBranch, color: "text-sl-verified" },
];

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
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setQuery("");
    setLoading(true);
    setTimeout(() => inputRef.current?.focus(), 20);

    fetch("/api/papers")
      .then(async (r) => {
        if (r.status === 401) {
          onClose();
          await handleUnauthorized();
          return;
        }
        if (!r.ok) return;
        const d = await safeJson<{ items?: QuickPaper[] }>(r);
        if (active) setPapers(d.items ?? []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open, onClose]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && open) onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const trimmedQuery = query.toLowerCase().trim();
  const filtered = papers.filter((p) => p.title.toLowerCase().includes(trimmedQuery));
  const filteredViews = WORKSPACE_VIEWS.filter((v) =>
    v.label.toLowerCase().includes(trimmedQuery),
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
            aria-label="Search manuscripts and workspace views"
            placeholder="Jump to manuscript, Library, Compare, Insights, or Pipeline..."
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
          {loading && papers.length === 0 ? (
            <div className="px-3 py-2 text-xs text-sl-muted">Loading manuscripts...</div>
          ) : filtered.length === 0 ? (
            <div className="px-3 py-2 text-xs text-sl-muted">
              {papers.length === 0
                ? "No papers uploaded yet."
                : "No manuscripts match your search."}
            </div>
          ) : (
            filtered.map((p) => (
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
            ))
          )}

          {filteredViews.length > 0 && (
            <>
              <span className="px-2.5 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-sl-muted">
                Workspace Views
              </span>
              {filteredViews.map((view) => {
                const Icon = view.icon;
                return (
                  <button
                    key={view.href}
                    type="button"
                    onClick={() => go(view.href)}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-sl-ink hover:bg-sl-subtle transition-colors cursor-pointer"
                  >
                    <Icon className={`w-4 h-4 ${view.color}`} aria-hidden="true" />
                    <span>{view.label}</span>
                  </button>
                );
              })}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
