"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  FileSearch,
  Scale,
  BarChart3,
  Lock,
  Folder,
  Sparkles,
  ArrowRight,
  CheckCircle2,
  Sun,
  Moon,
  Upload,
  Cpu,
  BookOpen,
  Quote,
} from "lucide-react";
import { useTheme } from "@/components/ui/ThemeProvider";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";

const CAPABILITIES = [
  {
    icon: FileSearch,
    title: "Citation-Grounded Q&A & PDF Viewer",
    description:
      "Ask deep technical questions and inspect every claim against the original PDF. Click any verified citation to jump directly to the exact page and highlighted quote.",
  },
  {
    icon: Scale,
    title: "Multi-Paper Comparison Matrix",
    description:
      "Compare 2 to 5 manuscripts side-by-side across methodology, datasets, quantitative metrics, and limitations—then export clean Markdown tables for your thesis or review.",
  },
  {
    icon: BarChart3,
    title: "Structured Paper Insights",
    description:
      "Automatically extract problem statements, architectures, benchmarks, results, and open research gaps—each facet independently verified against retrieved passages.",
  },
  {
    icon: Cpu,
    title: "PDF Parsing & Vision OCR Fallback",
    description:
      "Upload manuscripts up to 50 MB directly to private storage. Scanned archival PDFs without text layers automatically fall back to multimodal Vision OCR.",
  },
  {
    icon: Folder,
    title: "Collections & 1-Click BibTeX / APA",
    description:
      "Organize papers into course or lab folders, deduplicate uploads via SHA-256 hashing, and copy formatted BibTeX or APA citations directly into Overleaf or Word.",
  },
  {
    icon: Lock,
    title: "Private by Default & Explicit Refusal",
    description:
      "Row-Level Security isolates every researcher's workspace. When a document lacks supporting evidence, ScholarLens explicitly refuses instead of fabricating answers.",
  },
];

const WORKFLOW_STEPS = [
  {
    step: "01",
    icon: Upload,
    title: "Upload Private Manuscripts",
    description:
      "Drag and drop academic PDFs up to 50 MB. Files stream directly to encrypted private storage with automatic SHA-256 deduplication.",
  },
  {
    step: "02",
    icon: BookOpen,
    title: "Structured Vector Indexing",
    description:
      "Sections are extracted, normalized, chunked, and embedded into a workspace-isolated pgvector HNSW index for sub-second semantic retrieval.",
  },
  {
    step: "03",
    icon: ShieldCheck,
    title: "Verify & Synthesize Evidence",
    description:
      "Every generated claim passes deterministic quote verification (>= 85% match) with DB-sourced page numbers before reaching your screen.",
  },
];

export default function LandingPage() {
  const { theme, toggleTheme } = useTheme();
  const [authenticated, setAuthenticated] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { authenticated?: boolean } | null) => {
        if (active && data?.authenticated) setAuthenticated(true);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-sl-bg text-sl-ink">
      {/* Top Marketing Navigation */}
      <header className="sticky top-0 z-50 bg-sl-surface/90 backdrop-blur-md border-b border-sl-border">
        <div className="h-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5 shrink-0">
            <img
              src="/logo.svg"
              alt="ScholarLens"
              className="w-9 h-9 rounded-lg border border-sl-border shadow-[var(--sl-shadow-sm)]"
            />
            <span className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-sl-ink">
              ScholarLens
            </span>
          </Link>

          <nav aria-label="Landing navigation" className="hidden md:flex items-center gap-7 text-sm font-medium text-sl-muted">
            <a href="#capabilities" className="hover:text-sl-ink transition-colors">
              Capabilities
            </a>
            <a href="#workflow" className="hover:text-sl-ink transition-colors">
              How It Works
            </a>
            <a href="#verification" className="hover:text-sl-ink transition-colors">
              Verification Standard
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <Button
              variant="secondary"
              size="icon"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            >
              {theme === "dark" ? (
                <Sun className="w-4 h-4 text-amber-400" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4 text-sl-muted" aria-hidden="true" />
              )}
            </Button>

            {authenticated ? (
              <Link
                href="/library"
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-sl-primary text-sl-on-primary hover:bg-sl-primary-hover text-xs font-semibold transition-colors"
              >
                <span>Open Workspace</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            ) : (
              <>
                <Link
                  href="/sign-in"
                  className="inline-flex items-center h-9 px-3.5 rounded-lg bg-sl-subtle border border-sl-border hover:bg-sl-hover text-xs font-semibold text-sl-ink transition-colors"
                >
                  Sign In
                </Link>
                <Link
                  href="/sign-in?mode=signup"
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-sl-primary text-sl-on-primary hover:bg-sl-primary-hover text-xs font-semibold transition-colors"
                >
                  <span>Get Started</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="main-content" className="flex-1">
        {/* Hero Section */}
        <section className="relative overflow-hidden border-b border-sl-border">
          <div
            className="absolute inset-0 pointer-events-none opacity-40 dark:opacity-25"
            style={{
              backgroundImage:
                "radial-gradient(circle at 20% 20%, rgba(79, 70, 229, 0.16), transparent 45%), radial-gradient(circle at 80% 10%, rgba(6, 182, 212, 0.14), transparent 40%)",
            }}
            aria-hidden="true"
          />

          <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-6 flex flex-col gap-6">
              <Badge tone="primary" className="w-fit">
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                EVIDENCE-GROUNDED ACADEMIC RAG
              </Badge>

              <h1 className="font-[family-name:var(--font-display)] text-4xl sm:text-5xl font-bold tracking-tight text-sl-ink leading-[1.12]">
                Understand research papers with evidence, not guesses.
              </h1>

              <p className="text-base sm:text-lg text-sl-muted leading-relaxed max-w-xl">
                Upload academic PDFs into your private workspace. ScholarLens extracts sections,
                indexes passages in <code className="font-mono text-sm text-sl-ink">pgvector</code>,
                and answers every question strictly from retrieved text with verified page and
                section citations.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href={authenticated ? "/library" : "/sign-in?mode=signup"}
                  className="inline-flex items-center gap-2 h-11 px-6 rounded-xl bg-sl-primary text-sl-on-primary hover:bg-sl-primary-hover text-sm font-semibold shadow-[var(--sl-shadow-sm)] transition-colors"
                >
                  <span>{authenticated ? "Go to My Library" : "Create Free Workspace"}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
                {!authenticated && (
                  <Link
                    href="/sign-in"
                    className="inline-flex items-center gap-2 h-11 px-5 rounded-xl bg-sl-surface border border-sl-border hover:bg-sl-subtle text-sm font-semibold text-sl-ink transition-colors"
                  >
                    <span>Sign In</span>
                  </Link>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs text-sl-muted">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-sl-verified" aria-hidden="true" />
                  Zero hallucinated citations
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-sl-verified" aria-hidden="true" />
                  Private workspace isolation
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-sl-verified" aria-hidden="true" />
                  Up to 50 MB PDFs + OCR
                </span>
              </div>
            </div>

            {/* Product Verification Preview Card */}
            <div className="lg:col-span-6">
              <Card className="p-6 flex flex-col gap-4 shadow-[var(--sl-shadow-md)]">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-sl-border">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-sl-verified-dot" aria-hidden="true" />
                    <span className="font-mono text-xs font-semibold text-sl-ink">
                      Grounded Evidence Engine
                    </span>
                  </div>
                  <Badge tone="verified">
                    <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    100% Verified
                  </Badge>
                </div>

                <div className="self-end max-w-[85%] rounded-xl px-4 py-2.5 bg-sl-primary text-sl-on-primary text-xs sm:text-sm leading-relaxed">
                  What BLEU score did the big Transformer achieve on WMT 2014 English-to-German?
                </div>

                <div className="rounded-xl p-4 bg-sl-subtle border border-sl-border flex flex-col gap-3">
                  <div className="flex items-center justify-between text-[11px] font-semibold">
                    <span className="text-sl-verified inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      VERIFIED · CONFIDENCE: HIGH
                    </span>
                    <span className="font-mono text-sl-muted">match: 100%</span>
                  </div>
                  <p className="text-sm text-sl-ink leading-relaxed">
                    The big Transformer model achieved a BLEU score of <strong>28.4</strong> on the
                    WMT 2014 English-to-German translation task.{" "}
                    <span className="font-mono font-bold text-sl-primary">[1]</span>
                  </p>
                  <div className="p-3 rounded-lg bg-sl-surface border border-sl-border text-xs text-sl-muted flex flex-col gap-1">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-sl-primary">
                        [1] p.8 · 6. Results
                      </span>
                      <Quote className="w-3.5 h-3.5 text-sl-muted" aria-hidden="true" />
                    </div>
                    <span className="italic">
                      &ldquo;On the WMT 2014 English-to-German translation task, the big Transformer
                      model achieves 28.4 BLEU...&rdquo;
                    </span>
                  </div>
                </div>

                <div className="rounded-lg px-3.5 py-2.5 bg-sl-danger-soft/70 border border-sl-danger/25 text-xs text-sl-on-danger-soft flex items-center justify-between gap-2">
                  <span>
                    <strong>No evidence in paper?</strong> Explicit refusal enforced automatically.
                  </span>
                  <span className="font-mono text-[11px] shrink-0">REFUSAL_SAFE</span>
                </div>
              </Card>
            </div>
          </div>
        </section>

        {/* Quantitative Standards Strip */}
        <section id="verification" className="border-b border-sl-border bg-sl-surface">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 grid grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="flex flex-col gap-1">
              <span className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl font-bold text-sl-ink font-mono">
                0%
              </span>
              <span className="text-xs font-semibold text-sl-ink">Unverified Citations</span>
              <span className="text-xs text-sl-muted">
                Every citation is validated against retrieved DB chunks.
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl font-bold text-sl-ink font-mono">
                &gt;= 85%
              </span>
              <span className="text-xs font-semibold text-sl-ink">Quote Match Threshold</span>
              <span className="text-xs text-sl-muted">
                Deterministic verbatim verification before delivery.
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl font-bold text-sl-ink font-mono">
                50 MB
              </span>
              <span className="text-xs font-semibold text-sl-ink">Direct PDF Ingestion</span>
              <span className="text-xs text-sl-muted">
                Signed storage uploads with automatic Vision OCR fallback.
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl font-bold text-sl-ink font-mono">
                RLS
              </span>
              <span className="text-xs font-semibold text-sl-ink">Workspace Isolation</span>
              <span className="text-xs text-sl-muted">
                PostgreSQL Row-Level Security &amp; private encrypted buckets.
              </span>
            </div>
          </div>
        </section>

        {/* Capabilities Grid */}
        <section id="capabilities" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
          <div className="max-w-2xl mb-12 flex flex-col gap-2">
            <Badge tone="neutral" className="w-fit font-mono">
              PLATFORM CAPABILITIES
            </Badge>
            <h2 className="font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight text-sl-ink">
              Built for serious academic workflows
            </h2>
            <p className="text-sm sm:text-base text-sl-muted">
              Designed for BS/MS students, FYP teams, faculty, and research labs who need verifiable
              literature analysis rather than generic chat outputs.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {CAPABILITIES.map((item) => {
              const Icon = item.icon;
              return (
                <Card key={item.title} interactive className="p-6 flex flex-col gap-3">
                  <div className="w-10 h-10 rounded-xl bg-sl-primary-soft text-sl-primary flex items-center justify-center">
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <h3 className="font-[family-name:var(--font-display)] text-base font-bold text-sl-ink">
                    {item.title}
                  </h3>
                  <p className="text-sm text-sl-muted leading-relaxed">{item.description}</p>
                </Card>
              );
            })}
          </div>
        </section>

        {/* 3-Step Workflow */}
        <section id="workflow" className="border-y border-sl-border bg-sl-surface">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
            <div className="max-w-2xl mb-12 flex flex-col gap-2">
              <Badge tone="neutral" className="w-fit font-mono">
                HOW IT WORKS
              </Badge>
              <h2 className="font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight text-sl-ink">
                From raw PDF to verified synthesis in seconds
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {WORKFLOW_STEPS.map((s) => {
                const Icon = s.icon;
                return (
                  <div
                    key={s.step}
                    className="p-6 rounded-2xl bg-sl-bg border border-sl-border flex flex-col gap-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-sl-primary px-2.5 py-1 rounded-md bg-sl-primary-soft">
                        STEP {s.step}
                      </span>
                      <Icon className="w-5 h-5 text-sl-muted" aria-hidden="true" />
                    </div>
                    <h3 className="font-[family-name:var(--font-display)] text-lg font-bold text-sl-ink">
                      {s.title}
                    </h3>
                    <p className="text-sm text-sl-muted leading-relaxed">{s.description}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
          <div className="rounded-2xl bg-indigo-600 dark:bg-indigo-950 text-white p-8 sm:p-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 border border-indigo-500/30">
            <div className="max-w-xl flex flex-col gap-2">
              <h2 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl font-bold">
                Ready to read papers with verifiable evidence?
              </h2>
              <p className="text-sm sm:text-base text-indigo-100">
                Create your private research workspace in seconds. Your uploaded PDFs stay private
                and are never used for model training.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link
                href={authenticated ? "/library" : "/sign-in?mode=signup"}
                className="inline-flex items-center gap-2 h-11 px-6 rounded-xl bg-white text-indigo-700 hover:bg-indigo-50 text-sm font-semibold transition-colors"
              >
                <span>{authenticated ? "Open My Workspace" : "Get Started Free"}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-sl-border bg-sl-surface">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-sl-muted">
          <div className="flex items-center gap-2.5">
            <img src="/logo.svg" alt="ScholarLens" className="w-6 h-6 rounded-md" />
            <span className="font-semibold text-sl-ink">ScholarLens</span>
            <span>· Evidence-grounded research platform</span>
          </div>
          <div className="flex items-center gap-5">
            <Link href="/sign-in" className="hover:text-sl-ink transition-colors">
              Sign In
            </Link>
            <Link href="/sign-in?mode=signup" className="hover:text-sl-ink transition-colors">
              Create Account
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
