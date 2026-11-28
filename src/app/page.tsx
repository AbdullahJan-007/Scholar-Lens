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
  ArrowRight,
  CheckCircle2,
  Sun,
  Moon,
  Upload,
  Sparkles,
  BookOpen,
  Quote,
} from "lucide-react";
import { useTheme } from "@/components/ui/ThemeProvider";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

const FEATURES = [
  {
    icon: FileSearch,
    title: "Ask & Verify Side-by-Side",
    description:
      "Ask detailed questions about any uploaded paper. Click any citation to jump directly to the exact page and highlighted passage in the original PDF.",
  },
  {
    icon: Scale,
    title: "Compare Multiple Papers",
    description:
      "Select 2 to 5 studies to generate a structured comparison matrix of methods, datasets, results, and gaps—ready to export to Markdown.",
  },
  {
    icon: BarChart3,
    title: "Instant Structured Summaries",
    description:
      "Break down dense papers into Problem, Methodology, Datasets, Quantitative Results, and Limitations—every point linked to its source page.",
  },
  {
    icon: BookOpen,
    title: "Works on Scanned PDFs Too",
    description:
      "Upload PDFs up to 50 MB. Even older scanned journal papers without selectable text are automatically read and indexed cleanly.",
  },
  {
    icon: Folder,
    title: "Folders & 1-Click Citations",
    description:
      "Organize papers into project folders and copy formatted BibTeX or APA references into Overleaf, Zotero, or Word with a single click.",
  },
  {
    icon: Lock,
    title: "Private & Honest by Design",
    description:
      "Your library is completely private to your account. If a paper does not contain the answer, ScholarLens tells you directly instead of guessing.",
  },
];

const STEPS = [
  {
    num: "1",
    icon: Upload,
    title: "Upload your PDFs",
    description:
      "Drop your research papers into your private workspace. Large manuscripts up to 50 MB upload smoothly in seconds.",
  },
  {
    num: "2",
    icon: Sparkles,
    title: "Automatic indexing",
    description:
      "ScholarLens reads every section, table, and page—preparing your papers for fast semantic search and cross-paper comparison.",
  },
  {
    num: "3",
    icon: ShieldCheck,
    title: "Get cited answers",
    description:
      "Ask questions, extract structured insights, and verify every claim directly against the original quoted text.",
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
      {/* Clean Top Navigation */}
      <header className="sticky top-0 z-50 bg-sl-surface/85 backdrop-blur-lg border-b border-sl-border">
        <div className="h-16 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5 shrink-0">
            <img
              src="/logo.svg"
              alt="ScholarLens"
              className="w-9 h-9 rounded-xl border border-sl-border shadow-[var(--sl-shadow-sm)]"
            />
            <span className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-sl-ink">
              ScholarLens
            </span>
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-8 text-sm font-medium text-sl-muted"
          >
            <a href="#features" className="hover:text-sl-ink transition-colors">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-sl-ink transition-colors">
              How it works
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
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-sl-primary text-sl-on-primary hover:bg-sl-primary-hover text-xs font-semibold transition-colors"
              >
                <span>Open Library</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            ) : (
              <>
                <Link
                  href="/sign-in"
                  className="inline-flex items-center h-9 px-3.5 rounded-xl text-xs font-semibold text-sl-ink hover:bg-sl-subtle transition-colors"
                >
                  Sign In
                </Link>
                <Link
                  href="/sign-in?mode=signup"
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-sl-primary text-sl-on-primary hover:bg-sl-primary-hover text-xs font-semibold shadow-[var(--sl-shadow-sm)] transition-colors"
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
        <section className="relative overflow-hidden">
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              backgroundImage:
                "radial-gradient(ellipse 70% 50% at 50% -10%, rgba(79, 70, 229, 0.14), transparent)",
            }}
            aria-hidden="true"
          />

          <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-16 pb-20 sm:pt-24 sm:pb-28 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-6 flex flex-col gap-6">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-sl-primary">
                Research Reading Assistant
              </p>

              <h1 className="font-[family-name:var(--font-display)] text-4xl sm:text-5xl font-extrabold tracking-tight text-sl-ink leading-[1.1]">
                Understand research papers with evidence, not guesses.
              </h1>

              <p className="text-base sm:text-lg text-sl-muted leading-relaxed max-w-lg">
                Upload your academic PDFs, ask complex questions, and compare studies
                side-by-side. Every single answer is backed by exact page numbers and verbatim
                quotes from your papers.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href={authenticated ? "/library" : "/sign-in?mode=signup"}
                  className="inline-flex items-center gap-2 h-12 px-6 rounded-xl bg-sl-primary text-sl-on-primary hover:bg-sl-primary-hover text-sm font-semibold shadow-[var(--sl-shadow-md)] transition-all"
                >
                  <span>{authenticated ? "Open My Library" : "Start Free"}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
                {!authenticated && (
                  <Link
                    href="/sign-in"
                    className="inline-flex items-center h-12 px-6 rounded-xl bg-sl-surface border border-sl-border hover:bg-sl-subtle text-sm font-semibold text-sl-ink transition-colors"
                  >
                    Sign In
                  </Link>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs font-medium text-sl-muted">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-sl-verified" aria-hidden="true" />
                  Verified page citations
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-sl-verified" aria-hidden="true" />
                  Private workspace
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-sl-verified" aria-hidden="true" />
                  Free to get started
                </span>
              </div>
            </div>

            {/* Clean Visual Product Preview */}
            <div className="lg:col-span-6">
              <Card className="p-6 sm:p-7 rounded-2xl flex flex-col gap-4 shadow-[var(--sl-shadow-md)] border-sl-border/80">
                <div className="flex items-center justify-between pb-3.5 border-b border-sl-border">
                  <div className="flex items-center gap-2.5">
                    <div className="w-2.5 h-2.5 rounded-full bg-emerald-500" aria-hidden="true" />
                    <span className="text-xs font-semibold text-sl-ink">
                      Attention Is All You Need.pdf
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-sl-verified">
                    <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    Verified Source
                  </span>
                </div>

                <div className="self-end max-w-[85%] rounded-2xl rounded-tr-sm px-4 py-3 bg-sl-primary text-sl-on-primary text-sm leading-relaxed">
                  What BLEU score did the big Transformer achieve on WMT 2014 English-to-German?
                </div>

                <div className="rounded-2xl rounded-tl-sm p-4 bg-sl-subtle border border-sl-border flex flex-col gap-3">
                  <p className="text-sm text-sl-ink leading-relaxed">
                    The big Transformer model achieved <strong>28.4 BLEU</strong> on the WMT 2014
                    English-to-German translation task, outperforming previous ensembles by over 2.0
                    BLEU. <span className="font-semibold text-sl-primary">[1]</span>
                  </p>

                  <div className="p-3.5 rounded-xl bg-sl-surface border border-sl-border text-xs text-sl-muted flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-sl-primary">
                        Page 8 · Section 6. Results
                      </span>
                      <Quote className="w-3.5 h-3.5 text-sl-muted/70" aria-hidden="true" />
                    </div>
                    <p className="italic leading-relaxed">
                      &ldquo;On the WMT 2014 English-to-German translation task, the big Transformer
                      model achieves 28.4 BLEU...&rdquo;
                    </p>
                  </div>
                </div>
              </Card>
            </div>
          </div>
        </section>

        {/* Features Grid */}
        <section id="features" className="border-t border-sl-border bg-sl-surface">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-20 sm:py-24">
            <div className="max-w-2xl mb-14 flex flex-col gap-3">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-sl-primary">
                Features
              </p>
              <h2 className="font-[family-name:var(--font-display)] text-3xl sm:text-4xl font-bold tracking-tight text-sl-ink">
                Everything you need for serious literature review
              </h2>
              <p className="text-base text-sl-muted leading-relaxed">
                Built for university students, thesis writers, and researchers who need accurate,
                verifiable answers from their own reading list.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {FEATURES.map((item) => {
                const Icon = item.icon;
                return (
                  <Card
                    key={item.title}
                    interactive
                    className="p-6 rounded-2xl flex flex-col gap-3.5"
                  >
                    <div className="w-11 h-11 rounded-xl bg-sl-primary-soft text-sl-primary flex items-center justify-center">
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
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="border-t border-sl-border bg-sl-bg">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-20 sm:py-24">
            <div className="max-w-2xl mb-14 flex flex-col gap-3">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-sl-primary">
                How it works
              </p>
              <h2 className="font-[family-name:var(--font-display)] text-3xl sm:text-4xl font-bold tracking-tight text-sl-ink">
                From PDF to verified answers in three steps
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {STEPS.map((s) => {
                const Icon = s.icon;
                return (
                  <div
                    key={s.num}
                    className="p-7 rounded-2xl bg-sl-surface border border-sl-border flex flex-col gap-4 shadow-[var(--sl-shadow-sm)]"
                  >
                    <div className="flex items-center justify-between">
                      <span className="w-8 h-8 rounded-full bg-sl-primary-soft text-sl-primary text-sm font-bold flex items-center justify-center">
                        {s.num}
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
        <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
          <div className="rounded-3xl bg-gradient-to-br from-indigo-950 via-indigo-900 to-slate-900 text-white p-10 sm:p-14 flex flex-col md:flex-row items-start md:items-center justify-between gap-8 shadow-[var(--sl-shadow-md)]">
            <div className="max-w-xl flex flex-col gap-3">
              <h2 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight">
                Start analyzing your papers with proof today.
              </h2>
              <p className="text-sm sm:text-base text-indigo-100/85 leading-relaxed">
                Create your free private workspace in seconds. Your documents stay yours and are
                never used to train external models.
              </p>
            </div>
            <Link
              href={authenticated ? "/library" : "/sign-in?mode=signup"}
              className="inline-flex items-center gap-2 h-12 px-7 rounded-xl bg-white text-indigo-900 hover:bg-indigo-50 text-sm font-semibold transition-colors shrink-0"
            >
              <span>{authenticated ? "Open Library" : "Create Free Account"}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>

      {/* Minimal Footer */}
      <footer className="border-t border-sl-border bg-sl-surface">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-sl-muted">
          <div className="flex items-center gap-2.5">
            <img src="/logo.svg" alt="ScholarLens" className="w-6 h-6 rounded-md" />
            <span className="font-semibold text-sl-ink">ScholarLens</span>
            <span>· Understand research papers with evidence.</span>
          </div>
          <div className="flex items-center gap-6">
            {authenticated ? (
              <Link href="/library" className="hover:text-sl-ink transition-colors font-medium">
                Open Library
              </Link>
            ) : (
              <>
                <Link href="/sign-in" className="hover:text-sl-ink transition-colors">
                  Sign In
                </Link>
                <Link href="/sign-in?mode=signup" className="hover:text-sl-ink transition-colors">
                  Create Account
                </Link>
              </>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
