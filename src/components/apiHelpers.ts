"use client";

export interface ApiErrorBody {
  type?: string;
  title?: string;
  detail?: string;
  details?: unknown;
}

/**
 * Safely parses JSON from a fetch Response without throwing on non-JSON
 * error bodies (e.g. 413/502 plain-text gateway responses).
 */
export async function safeJson<T = Record<string, unknown>>(res: Response): Promise<T> {
  try {
    return (await res.json()) as T;
  } catch {
    return {} as T;
  }
}

/**
 * Extracts a human-readable error message from ScholarLens RFC 7807-style error responses,
 * including field-level Zod validation details when present.
 */
export function extractErrorMessage(data: ApiErrorBody | null | undefined, fallback: string): string {
  if (!data) return fallback;
  if (data.type === "validation_error" && data.details && typeof data.details === "object") {
    for (const val of Object.values(data.details as Record<string, unknown>)) {
      if (Array.isArray(val) && typeof val[0] === "string" && val[0].trim()) {
        return val[0];
      }
      if (typeof val === "string" && val.trim()) {
        return val;
      }
    }
  }
  return data.title ?? data.detail ?? fallback;
}

let redirectingToSignIn = false;

/**
 * Handles 401 Unauthenticated responses cleanly:
 * Clears any expired httpOnly session cookie first so middleware.ts
 * does not bounce /sign-in back to /library in a redirect loop.
 */
export async function handleUnauthorized(nextPath?: string): Promise<void> {
  if (typeof window === "undefined" || redirectingToSignIn) return;
  redirectingToSignIn = true;
  try {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
  } finally {
    const target =
      nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")
        ? nextPath
        : window.location.pathname;
    const qs = target && target !== "/sign-in" ? `?next=${encodeURIComponent(target)}` : "";
    window.location.assign(`/sign-in${qs}`);
  }
}
