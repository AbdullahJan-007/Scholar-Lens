"use client";

import { Suspense, useEffect, useState } from "react";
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
  ArrowLeft,
  Eye,
  EyeOff,
} from "lucide-react";
import { useTheme } from "@/components/ui/ThemeProvider";
import { Button } from "@/components/ui/Button";
import { extractErrorMessage, safeJson, type ApiErrorBody } from "@/components/apiHelpers";

function SignInContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { theme, toggleTheme } = useTheme();

  const urlMode = searchParams.get("mode");
  const initialMode = urlMode === "signup" ? "signup" : "signin";
  const rawNext = searchParams.get("next") || "/library";
  const safeNextPath = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/library";

  const [mode, setMode] = useState<"signin" | "signup" | "reset">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    if (urlMode === "signup") {
      setMode("signup");
    } else if (urlMode === "signin") {
      setMode("signin");
    }
  }, [urlMode]);

  function switchMode(next: "signin" | "signup" | "reset") {
    setMode(next);
    setErrorMsg(null);
    setInfoMsg(null);
  }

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
        const data = await safeJson<{ message?: string } & ApiErrorBody>(res);
        if (!res.ok) {
          setErrorMsg(extractErrorMessage(data, "Unable to send password reset email."));
          return;
        }
        setInfoMsg(
          data.message ?? "Check your inbox for a password reset link.",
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

      const data = await safeJson<
        {
          authenticated?: boolean;
          requiresEmailConfirmation?: boolean;
        } & ApiErrorBody
      >(res);

      if (!res.ok) {
        setErrorMsg(extractErrorMessage(data, "Invalid email or password. Please try again."));
        return;
      }

      if (data.requiresEmailConfirmation) {
        setInfoMsg("Account created! Please check your email to confirm, then sign in.");
        setMode("signin");
        return;
      }

      router.push(safeNextPath);
      router.refresh();
    } catch {
      setErrorMsg("Unable to connect right now. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-sl-bg flex items-center justify-center p-4 sm:p-6 relative">
      <div className="fixed top-4 left-4">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-sl-surface border border-sl-border hover:bg-sl-subtle text-xs font-medium text-sl-muted hover:text-sl-ink transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Home</span>
        </Link>
      </div>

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
        className="w-full max-w-[880px] grid grid-cols-1 md:grid-cols-12 rounded-2xl overflow-hidden bg-sl-surface border border-sl-border shadow-[var(--sl-shadow-md)]"
      >
        {/* Left Brand Panel */}
        <div className="md:col-span-5 bg-gradient-to-br from-indigo-950 via-indigo-900 to-slate-900 text-white p-8 sm:p-9 flex flex-col justify-between gap-10 relative overflow-hidden">
          <div
            className="absolute -right-20 -bottom-20 w-72 h-72 rounded-full bg-indigo-500/25 blur-3xl pointer-events-none"
            aria-hidden="true"
          />

          <div className="flex flex-col gap-5 z-10">
            <Link href="/" className="flex items-center gap-3 w-fit">
              <img src="/logo.svg" alt="ScholarLens" className="w-10 h-10 rounded-xl shadow-sm" />
              <span className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight">
                ScholarLens
              </span>
            </Link>

            <h1 className="font-[family-name:var(--font-display)] text-2xl font-bold leading-snug tracking-tight">
              Read research papers with clarity and proof.
            </h1>
            <p className="text-sm text-indigo-100/85 leading-relaxed">
              Ask questions across your PDFs, compare studies side-by-side, and verify every answer
              with exact page citations.
            </p>
          </div>

          <div className="flex flex-col gap-3.5 text-xs text-indigo-100/90 z-10">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" aria-hidden="true" />
              <span>Exact page numbers and verbatim quotes on every answer</span>
            </div>
            <div className="flex items-start gap-2.5">
              <Lock className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" aria-hidden="true" />
              <span>Private personal library—your papers are never shared</span>
            </div>
            <div className="flex items-start gap-2.5">
              <BookOpen className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" aria-hidden="true" />
              <span>Honest answers that never guess when evidence is missing</span>
            </div>
          </div>
        </div>

        {/* Right Auth Form */}
        <div className="md:col-span-7 p-8 sm:p-10 flex flex-col justify-center gap-6">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-sl-subtle border border-sl-border">
            <button
              type="button"
              onClick={() => switchMode("signin")}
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
              onClick={() => switchMode("signup")}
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
            <h2 className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-sl-ink">
              {mode === "signin"
                ? "Welcome back"
                : mode === "signup"
                  ? "Create your free account"
                  : "Reset your password"}
            </h2>
            <p className="text-sm text-sl-muted mt-1">
              {mode === "signin"
                ? "Sign in to open your private research library."
                : mode === "signup"
                  ? "Start uploading papers and getting cited answers in seconds."
                  : "Enter your email and we will send you a reset link."}
            </p>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-200"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div
              role="status"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs font-medium text-emerald-800 dark:text-emerald-200"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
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
                  minLength={2}
                  maxLength={80}
                  placeholder="Your full name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-11 px-3.5 rounded-xl bg-sl-subtle border border-sl-border text-sm font-normal text-sl-ink placeholder:text-sl-muted/70 outline-none focus:border-sl-primary focus:ring-2 focus:ring-sl-primary/15 transition-all"
                />
              </label>
            )}

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-sl-ink">
              Email Address
              <input
                type="email"
                name="email"
                autoComplete="email"
                required
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-11 px-3.5 rounded-xl bg-sl-subtle border border-sl-border text-sm font-normal text-sl-ink placeholder:text-sl-muted/70 outline-none focus:border-sl-primary focus:ring-2 focus:ring-sl-primary/15 transition-all"
              />
            </label>

            {mode !== "reset" && (
              <div className="flex flex-col gap-1.5 text-xs font-semibold text-sl-ink">
                <div className="flex items-center justify-between">
                  <label htmlFor="auth-password">Password</label>
                  {mode === "signin" && (
                    <button
                      type="button"
                      onClick={() => switchMode("reset")}
                      className="text-xs font-medium text-sl-primary hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? "text" : "password"}
                    name="password"
                    autoComplete={mode === "signin" ? "current-password" : "new-password"}
                    required
                    minLength={6}
                    maxLength={128}
                    placeholder="At least 6 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full h-11 pl-3.5 pr-11 rounded-xl bg-sl-subtle border border-sl-border text-sm font-normal text-sl-ink placeholder:text-sl-muted/70 outline-none focus:border-sl-primary focus:ring-2 focus:ring-sl-primary/15 transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-sl-muted hover:text-sl-ink hover:bg-sl-hover/60 transition-colors cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              disabled={submitting}
              className="h-11 rounded-xl justify-center mt-1 text-sm font-semibold"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>
                    {mode === "signin"
                      ? "Signing in..."
                      : mode === "signup"
                        ? "Creating account..."
                        : "Sending reset link..."}
                  </span>
                </>
              ) : (
                <>
                  <span>
                    {mode === "signin"
                      ? "Sign In"
                      : mode === "signup"
                        ? "Create Free Account"
                        : "Send Reset Link"}
                  </span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </>
              )}
            </Button>
          </form>

          <p className="text-center text-xs text-sl-muted">
            {mode === "signin" ? (
              <>
                New to ScholarLens?{" "}
                <button
                  type="button"
                  onClick={() => switchMode("signup")}
                  className="text-sl-primary font-semibold hover:underline cursor-pointer"
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <button
                  type="button"
                  onClick={() => switchMode("signin")}
                  className="text-sl-primary font-semibold hover:underline cursor-pointer"
                >
                  Sign in
                </button>
              </>
            )}
          </p>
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
