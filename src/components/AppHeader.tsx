"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpen,
  BarChart3,
  GitBranch,
  Scale,
  Search,
  Upload,
  FlaskConical,
  LogIn,
  LogOut,
  Sun,
  Moon,
  Menu,
  X,
} from "lucide-react";
import { useTheme } from "@/components/ui/ThemeProvider";
import { Button } from "@/components/ui/Button";
import { CommandSearch } from "@/components/ui/CommandSearch";

const NAV_ITEMS = [
  {
    href: "/library",
    label: "Library",
    icon: BookOpen,
    match: (p: string) => p === "/library" || p.startsWith("/papers/"),
  },
  {
    href: "/insights",
    label: "Paper Insights",
    icon: BarChart3,
    match: (p: string) => p.startsWith("/insights"),
  },
  {
    href: "/compare",
    label: "Compare",
    icon: Scale,
    match: (p: string) => p.startsWith("/compare"),
  },
  {
    href: "/pipeline",
    label: "Pipeline",
    icon: GitBranch,
    match: (p: string) => p.startsWith("/pipeline"),
  },
];

interface SessionInfo {
  authenticated: boolean;
  user: {
    id: string;
    email: string;
    name: string;
    workspaceId: string;
    workspaceName: string;
  } | null;
}

let cachedSession: SessionInfo | null = null;

export function AppHeader({ onUploadClick }: { onUploadClick?: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [cmdOpen, setCmdOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [session, setSession] = useState<SessionInfo | null>(cachedSession);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((v) => !v);
      } else if (e.key === "Escape") {
        setMobileOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: SessionInfo | null) => {
        if (active && data) {
          cachedSession = data;
          setSession(data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [pathname]);

  async function handleLogout() {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Proceed to clear local session and redirect even if logout request fails
    } finally {
      cachedSession = null;
      setSession(null);
      setMobileOpen(false);
      router.push("/sign-in");
      router.refresh();
    }
  }

  const workspaceLabel = session?.user?.workspaceName ?? "Research Workspace";

  return (
    <>
      <header className="fixed top-0 left-0 right-0 z-50 bg-sl-surface/90 backdrop-blur-md border-b border-sl-border">
        <div className="h-16 max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
          {/* Left: Brand + Workspace */}
          <div className="flex items-center gap-4 min-w-0">
            <Link href="/library" className="flex items-center gap-2.5 shrink-0">
              <img
                src="/logo.svg"
                alt="ScholarLens"
                className="w-9 h-9 rounded-lg border border-sl-border shadow-[var(--sl-shadow-sm)]"
              />
              <div className="flex items-center gap-2">
                <span className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-sl-ink">
                  ScholarLens
                </span>
              </div>
            </Link>

            <div className="hidden lg:block h-5 w-px bg-sl-border" aria-hidden="true" />

            <div className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-sl-subtle border border-sl-border text-xs font-medium text-sl-ink">
              <FlaskConical className="w-3.5 h-3.5 text-sl-primary shrink-0" aria-hidden="true" />
              <span className="truncate max-w-[180px]" title={workspaceLabel}>
                {workspaceLabel}
              </span>
            </div>
          </div>

          {/* Center: Pill Navigation */}
          <nav
            aria-label="Primary navigation"
            className="hidden xl:flex items-center gap-1 bg-sl-subtle border border-sl-border p-1 rounded-xl"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = item.match(pathname);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm transition-colors whitespace-nowrap ${
                    active
                      ? "bg-sl-surface text-sl-ink font-semibold shadow-[var(--sl-shadow-sm)]"
                      : "text-sl-muted hover:text-sl-ink hover:bg-sl-hover/60 font-medium"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Right: Command Search, Theme Toggle, Upload CTA, Auth */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              aria-label="Open quick search (Ctrl+K)"
              className="hidden md:flex items-center gap-2 h-9 px-3 rounded-lg bg-sl-subtle border border-sl-border hover:border-sl-border-strong text-sl-muted hover:text-sl-ink text-xs font-medium transition-colors cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Quick jump</span>
              <kbd className="px-1.5 py-0.5 rounded bg-sl-surface border border-sl-border font-mono text-[10px] text-sl-muted">
                ⌘K
              </kbd>
            </button>

            <Button
              variant="secondary"
              size="icon"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              title={theme === "dark" ? "Light mode" : "Dark mode"}
            >
              {theme === "dark" ? (
                <Sun className="w-4 h-4 text-amber-400" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4 text-sl-muted" aria-hidden="true" />
              )}
            </Button>

            {onUploadClick ? (
              <Button variant="primary" size="sm" onClick={onUploadClick}>
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Upload PDF</span>
              </Button>
            ) : (
              <Link
                href="/library#drop-zone"
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-sl-primary text-sl-on-primary hover:bg-sl-primary-hover text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Upload PDF</span>
              </Link>
            )}

            {session?.authenticated && session.user ? (
              <button
                type="button"
                onClick={handleLogout}
                title={`Signed in as ${session.user.email}`}
                className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-sl-subtle border border-sl-border hover:bg-sl-hover text-sl-ink text-xs font-semibold transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5 text-sl-muted" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            ) : (
              <Link
                href="/sign-in"
                className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-sl-subtle border border-sl-border hover:bg-sl-hover text-sl-ink text-xs font-semibold transition-colors"
              >
                <LogIn className="w-3.5 h-3.5 text-sl-muted" aria-hidden="true" />
                <span>Sign In</span>
              </Link>
            )}

            <Button
              variant="secondary"
              size="icon"
              className="xl:hidden"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label={mobileOpen ? "Close menu" : "Open navigation menu"}
              aria-expanded={mobileOpen}
            >
              {mobileOpen ? (
                <X className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Menu className="w-4 h-4" aria-hidden="true" />
              )}
            </Button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileOpen && (
          <nav
            aria-label="Mobile navigation"
            className="xl:hidden border-t border-sl-border bg-sl-surface px-4 py-3 flex flex-col gap-1"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = item.match(pathname);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium ${
                    active
                      ? "bg-sl-primary-soft text-sl-primary font-semibold"
                      : "text-sl-muted hover:bg-sl-subtle hover:text-sl-ink"
                  }`}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}

            <div className="my-1.5 border-t border-sl-border" />

            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                setCmdOpen(true);
              }}
              className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium text-sl-muted hover:bg-sl-subtle hover:text-sl-ink cursor-pointer"
            >
              <Search className="w-4 h-4" aria-hidden="true" />
              <span>Quick Search</span>
            </button>

            {session?.authenticated && session.user ? (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-sl-subtle mt-1">
                <span className="text-xs text-sl-muted truncate">{session.user.email}</span>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-sl-surface border border-sl-border text-xs font-semibold text-sl-ink hover:bg-sl-hover cursor-pointer shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5 text-sl-muted" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              </div>
            ) : (
              <Link
                href="/sign-in"
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-semibold text-sl-primary hover:bg-sl-primary-soft"
              >
                <LogIn className="w-4 h-4" aria-hidden="true" />
                <span>Sign In</span>
              </Link>
            )}
          </nav>
        )}
      </header>

      <CommandSearch open={cmdOpen} onClose={() => setCmdOpen(false)} />
    </>
  );
}
