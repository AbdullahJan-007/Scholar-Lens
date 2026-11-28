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
 * Verifies the active user session from HTTP-only cookie or Bearer token via Supabase Auth.
 * Returns null if unauthenticated.
 */
export async function resolveOptionalSession(req: NextRequest): Promise<SessionContext | null> {
  const cookieToken = req.cookies.get(AUTH_COOKIE_NAME)?.value;
  const authHeader = req.headers.get("authorization");
  const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : undefined;
  const token = cookieToken || bearerToken;

  if (!token) return null;

  const supabase = getSupabaseAuthClient();
  if (!supabase) return null;

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return null;

  const userId = `usr_${data.user.id.replace(/[^a-zA-Z0-9]/g, "").slice(0, 14)}`;
  const email = data.user.email ?? `${userId}@scholarlens.app`;
  const metaName =
    typeof data.user.user_metadata?.name === "string" && data.user.user_metadata.name.trim()
      ? data.user.user_metadata.name.trim()
      : email.split("@")[0] || "Researcher";
  const workspaceId = deriveUserWorkspaceId(data.user.id);
  const workspaceName = `${metaName}'s Research Lab`;

  if (isDatabaseConfigured()) {
    await ensureDbUserAndWorkspace({
      userId,
      email,
      name: metaName,
      workspaceId,
      workspaceName,
    }).catch(() => {});
  }

  return {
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
