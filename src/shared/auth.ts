import { createClient } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import type { WorkspaceMembership } from "@/modules/identity";
import { getEnv } from "./env";
import { isDatabaseConfigured } from "./prisma";
import { ensureDbUserAndWorkspace } from "./persistence";
import { DEFAULT_USER_ID, DEFAULT_WORKSPACE_ID } from "./runtime";

export const AUTH_COOKIE_NAME = "sl_access_token";

export interface SessionContext {
  authenticated: boolean;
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
 * Resolves the active user session from HTTP-only cookie or Bearer token via Supabase Auth.
 * - Authenticated users receive their own isolated private workspace (`ws_<uid>`).
 * - Unauthenticated visitors smoothly fall back to the shared demo workspace so
 *   reviewers can inspect seeded papers immediately before signing up.
 */
export async function resolveSession(req: NextRequest): Promise<SessionContext> {
  const cookieToken = req.cookies.get(AUTH_COOKIE_NAME)?.value;
  const authHeader = req.headers.get("authorization");
  const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : undefined;
  const token = cookieToken || bearerToken;

  if (token) {
    const supabase = getSupabaseAuthClient();
    if (supabase) {
      const { data, error } = await supabase.auth.getUser(token);
      if (!error && data.user) {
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
    }
  }

  return {
    authenticated: false,
    userId: DEFAULT_USER_ID,
    email: "abdullah.jan@university.edu",
    name: "Abdullah Jan",
    workspaceId: DEFAULT_WORKSPACE_ID,
    workspaceName: "Bioinformatics Lab · Abdullah Jan",
    membership: {
      workspaceId: DEFAULT_WORKSPACE_ID,
      userId: DEFAULT_USER_ID,
      role: "OWNER",
    },
  };
}
