import { createClient } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import type { WorkspaceMembership } from "@/modules/identity";
import { UnauthenticatedError } from "./errors";
import { getEnv } from "./env";
import { isDatabaseConfigured } from "./prisma";
import { ensureDbUserAndWorkspace } from "./persistence";

export const AUTH_COOKIE_NAME = "sl_access_token";

export interface SessionContext {
  authenticated: true;
  userId: string;
  email: string;
  name: string;
  workspaceId: string;
  workspaceName: string;
  membership: WorkspaceMembership;
}

// Short-lived in-memory JWT verification cache (60s TTL) to avoid repeated
// Supabase Auth network round-trips across parallel page API calls.
const SESSION_CACHE_TTL_MS = 60_000;
const sessionCache = new Map<string, { session: SessionContext; expiresAt: number }>();

// Memoizes DB user/workspace provisioning per cold start so write endpoints
// never fail with foreign-key errors if a user logged in before DB provisioning.
const provisionedSessions = new Set<string>();

function decodeJwtExpMs(token: string): number | null {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as {
      exp?: unknown;
    };
    return typeof payload.exp === "number" ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

export function invalidateCachedSession(token: string | undefined): void {
  if (token) {
    sessionCache.delete(token);
  }
}

export function getAuthCookieOptions(maxAgeSeconds = 60 * 60) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

export function getSupabaseAuthClient() {
  const env = getEnv();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) return null;

  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export function deriveUserWorkspaceId(userId: string): string {
  const clean = userId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 14);
  return `ws_${clean}`;
}

/**
 * Ensures the authenticated user and personal workspace exist in PostgreSQL
 * before executing foreign-key-dependent writes (papers, collections, chats).
 */
export async function ensureSessionProvisioned(session: SessionContext): Promise<void> {
  if (!isDatabaseConfigured()) return;
  const key = `${session.userId}:${session.workspaceId}`;
  if (provisionedSessions.has(key)) return;

  await ensureDbUserAndWorkspace({
    userId: session.userId,
    email: session.email,
    name: session.name,
    workspaceId: session.workspaceId,
    workspaceName: session.workspaceName,
  });

  if (provisionedSessions.size > 1000) {
    provisionedSessions.clear();
  }
  provisionedSessions.add(key);
}

/**
 * Verifies the active user session from HTTP-only cookie or Bearer token via Supabase Auth.
 * Uses a 60s in-memory cache (capped to JWT exp) so parallel API calls resolve in <1ms.
 */
export async function resolveOptionalSession(req: NextRequest): Promise<SessionContext | null> {
  const cookieToken = req.cookies.get(AUTH_COOKIE_NAME)?.value;
  const authHeader = req.headers.get("authorization");
  const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : undefined;
  const token = cookieToken || bearerToken;

  if (!token) return null;

  const now = Date.now();
  const jwtExpMs = decodeJwtExpMs(token);
  if (jwtExpMs !== null && jwtExpMs <= now) {
    sessionCache.delete(token);
    return null;
  }

  const cached = sessionCache.get(token);
  if (cached && cached.expiresAt > now) {
    return cached.session;
  }

  const supabase = getSupabaseAuthClient();
  if (!supabase) return null;

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    sessionCache.delete(token);
    return null;
  }

  const userId = `usr_${data.user.id.replace(/[^a-zA-Z0-9]/g, "").slice(0, 14)}`;
  const email = (data.user.email ?? `${userId}@scholarlens.app`).toLowerCase();
  const metaName =
    typeof data.user.user_metadata?.name === "string" && data.user.user_metadata.name.trim()
      ? data.user.user_metadata.name.trim()
      : email.split("@")[0] || "Researcher";
  const workspaceId = deriveUserWorkspaceId(data.user.id);
  const workspaceName = `${metaName}'s Workspace`;

  const session: SessionContext = {
    authenticated: true,
    userId,
    email,
    name: metaName,
    workspaceId,
    workspaceName,
    membership: {
      workspaceId,
      userId,
      role: "OWNER",
    },
  };

  if (sessionCache.size > 500) {
    sessionCache.clear();
  }
  const cacheExpiresAt =
    jwtExpMs !== null ? Math.min(now + SESSION_CACHE_TTL_MS, jwtExpMs) : now + SESSION_CACHE_TTL_MS;
  if (cacheExpiresAt > now) {
    sessionCache.set(token, { session, expiresAt: cacheExpiresAt });
  }

  return session;
}

/**
 * Enforces strict authentication for all protected workspace API routes.
 * Throws 401 UnauthenticatedError when no valid session exists.
 */
export async function resolveSession(req: NextRequest): Promise<SessionContext> {
  const session = await resolveOptionalSession(req);
  if (!session) {
    throw new UnauthenticatedError("Sign in required to access your research workspace.");
  }
  return session;
}
