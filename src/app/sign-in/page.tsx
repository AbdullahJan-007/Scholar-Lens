"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ShieldCheck,
  Lock,
  BookOpen,
  ArrowRight,
  Sun,
  Moon,
  AlertCircle,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import { useTheme } from "@/components/ui/ThemeProvider";
import { Button } from "@/components/ui/Button";

function SignInContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { theme, toggleTheme } = useTheme();

  const initialMode = searchParams.get("mode") === "signup" ? "signup" : "signin";
  const nextPath = searchParams.get("next") || "/library";

  const [mode, setMode] = useState<"signin" | "signup" | "reset">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);

    try {
      if (mode === "reset") {
        const res = await fetch("/api/auth/reset-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email }),
        });
        const data = (await res.json()) as { message?: string; title?: string };
        if (!res.ok) {
          setErrorMsg(data.title ?? "Unable to send password reset email.");
          return;
        }
        setInfoMsg(
          data.message ?? "If an account exists for that email, a password reset link was sent.",
        );
        setMode("signin");
        return;
      }

      const endpoint = mode === "signin" ? "/api/auth/login" : "/api/auth/signup";
      const payload = mode === "signin" ? { email, password } : { name, email, password };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as {
        authenticated?: boolean;
        requiresEmailConfirmation?: boolean;
        title?: string;
        detail?: string;
      };

      if (!res.ok) {
        setErrorMsg(data.title ?? data.detail ?? "Authentication failed. Please check your details.");
        return;
      }

      if (data.requiresEmailConfirmation) {
        setInfoMsg(
          "Account created! Please check your email inbox to confirm your address, then sign in.",
        );
        setMode("signin");
        return;
      }

      router.push(nextPath.startsWith("/") ? nextPath : "/library");
      router.refresh();
    } catch {
      setErrorMsg("Network error while connecting to authentication service.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-sl-bg flex items-center justify-center p-4 sm:p-6 relative">
      <div className="fixed top-4 right-4">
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
      </div>

      <main
        id="main-content"
        className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-2 rounded-2xl overflow-hidden bg-sl-surface border border-sl-border shadow-[var(--sl-shadow-md)]"
      >
        {/* Left Brand Panel */}
        <div className="bg-indigo-600 dark:bg-indigo-950 text-white p-8 lg:p-10 flex flex-col justify-between gap-8 relative overflow-hidden">
          <div
            className="absolute -right-16 -bottom-16 w-64 h-64 rounded-full bg-cyan-400/20 blur-3xl pointer-events-none"
            aria-hidden="true"
          />
          <div className="flex flex-col gap-5 z-10">
            <div className="flex items-center gap-3">
              <img src="/logo.svg" alt="ScholarLens" className="w-11 h-11 rounded-xl shadow" />
              <div>
                <span className="font-[family-name:var(--font-display)] text-xl font-bold block">
                  ScholarLens
                </span>
                <span className="text-xs text-indigo-100">Research Suite</span>
              </div>
            </div>

            <h1 className="font-[family-name:var(--font-display)] text-2xl font-bold leading-snug">
              Understand research papers with evidence, not guesses.
            </h1>
            <p className="text-sm text-indigo-100 leading-relaxed">
              Every answer is strictly grounded in your uploaded manuscripts with verified page and
              section citations.
            </p>
          </div>

          <div className="flex flex-col gap-3 text-xs text-indigo-100 z-10">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
              <span>Deterministic quote-to-chunk citation validation</span>
            </div>
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
              <span>Private by default · Isolated personal workspace · Zero training</span>
            </div>
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
              <span>Explicit refusal when evidence is insufficient</span>
            </div>
          </div>
        </div>

        {/* Right Auth Form */}
        <div className="p-8 lg:p-10 flex flex-col justify-center gap-5">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-sl-subtle border border-sl-border">
            <button
              type="button"
              onClick={() => {
                setMode("signin");
                setErrorMsg(null);
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                mode === "signin"
                  ? "bg-sl-surface text-sl-ink shadow-[var(--sl-shadow-sm)]"
                  : "text-sl-muted hover:text-sl-ink"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setErrorMsg(null);
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                mode === "signup"
                  ? "bg-sl-surface text-sl-ink shadow-[var(--sl-shadow-sm)]"
                  : "text-sl-muted hover:text-sl-ink"
              }`}
            >
              Create Account
            </button>
          </div>

          <div>
            <h2 className="font-[family-name:var(--font-display)] text-2xl font-bold text-sl-ink">
              {mode === "signin"
                ? "Sign in to your workspace"
                : mode === "signup"
                  ? "Create your research workspace"
                  : "Reset your password"}
            </h2>
            <p className="text-xs text-sl-muted mt-1">
              Powered by Supabase Auth · Row-Level Workspace Isolation
            </p>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{infoMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            {mode === "signup" && (
              <label className="flex flex-col gap-1.5 text-xs font-semibold text-sl-ink">
                Full Name
                <input
                  type="text"
                  name="name"
                  autoComplete="name"
                  required
                  placeholder="Dr. Abdullah Jan"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-11 px-3.5 rounded-lg bg-sl-subtle border border-sl-border text-sm font-normal text-sl-ink outline-none focus:border-sl-primary transition-colors"
                />
              </label>
            )}

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-sl-ink">
              Academic Email
              <input
                type="email"
                name="email"
                autoComplete="email"
                required
                placeholder="you@university.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-11 px-3.5 rounded-lg bg-sl-subtle border border-sl-border text-sm font-normal text-sl-ink outline-none focus:border-sl-primary transition-colors"
              />
            </label>

            {mode !== "reset" && (
              <label className="flex flex-col gap-1.5 text-xs font-semibold text-sl-ink">
                <div className="flex items-center justify-between">
                  <span>Password</span>
                  {mode === "signin" && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode("reset");
                        setErrorMsg(null);
                      }}
                      className="text-[11px] font-medium text-sl-primary hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  name="password"
                  autoComplete={mode === "signin" ? "current-password" : "new-password"}
                  required
                  minLength={6}
                  placeholder="At least 6 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-11 px-3.5 rounded-lg bg-sl-subtle border border-sl-border text-sm font-normal text-sl-ink outline-none focus:border-sl-primary transition-colors"
                />
              </label>
            )}

            <Button
              type="submit"
              variant="primary"
              disabled={submitting}
              className="h-11 justify-center mt-1"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>
                    {mode === "signin"
                      ? "Signing in..."
                      : mode === "signup"
                        ? "Creating workspace..."
                        : "Sending reset link..."}
                  </span>
                </>
              ) : (
                <>
                  <span>
                    {mode === "signin"
                      ? "Enter Research Workspace"
                      : mode === "signup"
                        ? "Create Private Workspace"
                        : "Send Password Reset Link"}
                  </span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </>
              )}
            </Button>
          </form>

          <div className="pt-4 border-t border-sl-border flex items-center justify-between text-xs text-sl-muted">
            <span>Protected by RBAC &amp; Audit Logging</span>
            <Link href="/" className="text-sl-primary font-semibold hover:underline">
              Back to Home
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}

export default function SignInPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-sl-bg" />}>
      <SignInContent />
    </Suspense>
  );
}
