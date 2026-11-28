import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  AUTH_COOKIE_NAME,
  deriveUserWorkspaceId,
  getAuthCookieOptions,
  getSupabaseAuthClient,
} from "@/shared/auth";
import { getEnv } from "@/shared/env";
import { isDatabaseConfigured } from "@/shared/prisma";
import { ensureDbUserAndWorkspace } from "@/shared/persistence";
import {
  DependencyUnavailableError,
  ValidationError,
  readJsonBody,
  toErrorResponse,
} from "@/shared/errors";
import { globalRateLimiter } from "@/shared/rateLimit";

const signupSchema = z
  .object({
    name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
    email: z.string().trim().email("Please enter a valid email address"),
    password: z.string().min(6, "Password must be at least 6 characters").max(128),
  })
  .strict();

export async function POST(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? randomUUID();
  try {
    const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    globalRateLimiter.enforce(`auth-signup:${clientIp}`, 10, 60 * 60 * 1000);

    const body = await readJsonBody(req);
    const parsed = signupSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.flatten().fieldErrors);
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const env = getEnv();
    const supabase = getSupabaseAuthClient();
    if (!supabase) {
      throw new DependencyUnavailableError("supabase-auth");
    }

    let createdUserId: string | null = null;
    let accessToken: string | null = null;
    let expiresIn = 60 * 60;

    // Prefer admin auto-confirmed signup so users can enter their workspace immediately
    // without getting blocked by email confirmation rate limits.
    if (env.NEXT_PUBLIC_SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
      const adminClient = createClient(
        env.NEXT_PUBLIC_SUPABASE_URL,
        env.SUPABASE_SERVICE_ROLE_KEY,
        { auth: { persistSession: false, autoRefreshToken: false } },
      );

      const { data: adminData, error: adminErr } = await adminClient.auth.admin.createUser({
        email: normalizedEmail,
        password: parsed.data.password,
        email_confirm: true,
        user_metadata: { name: parsed.data.name },
      });

      if (adminErr || !adminData.user) {
        const isDuplicate = Boolean(adminErr?.message?.toLowerCase().includes("already"));
        const msg = isDuplicate
          ? "An account with this email already exists. Please sign in instead."
          : (adminErr?.message ?? "Unable to create account.");
        const status = isDuplicate ? 409 : 400;
        return NextResponse.json(
          { type: isDuplicate ? "conflict" : "signup_failed", title: msg, status, requestId },
          { status, headers: { "X-Request-Id": requestId } },
        );
      }

      createdUserId = adminData.user.id;

      const { data: signInData } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password: parsed.data.password,
      });
      accessToken = signInData.session?.access_token ?? null;
      if (typeof signInData.session?.expires_in === "number") {
        expiresIn = signInData.session.expires_in;
      }
    } else {
      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password: parsed.data.password,
        options: { data: { name: parsed.data.name } },
      });

      if (error || !data.user) {
        const isDuplicate = Boolean(error?.message?.toLowerCase().includes("already"));
        const status = isDuplicate ? 409 : 400;
        return NextResponse.json(
          {
            type: isDuplicate ? "conflict" : "signup_failed",
            title: error?.message ?? "Unable to create account.",
            status,
            requestId,
          },
          { status, headers: { "X-Request-Id": requestId } },
        );
      }

      createdUserId = data.user.id;
      accessToken = data.session?.access_token ?? null;
      if (typeof data.session?.expires_in === "number") {
        expiresIn = data.session.expires_in;
      }
    }

    const userId = `usr_${createdUserId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 14)}`;
    const workspaceId = deriveUserWorkspaceId(createdUserId);
    const workspaceName = `${parsed.data.name}'s Workspace`;

    if (isDatabaseConfigured()) {
      await ensureDbUserAndWorkspace({
        userId,
        email: normalizedEmail,
        name: parsed.data.name,
        workspaceId,
        workspaceName,
      });
    }

    const res = NextResponse.json(
      {
        authenticated: Boolean(accessToken),
        requiresEmailConfirmation: !accessToken,
        user: {
          id: userId,
          email: normalizedEmail,
          name: parsed.data.name,
          workspaceId,
          workspaceName,
        },
      },
      { status: 201, headers: { "X-Request-Id": requestId } },
    );

    if (accessToken) {
      res.cookies.set(AUTH_COOKIE_NAME, accessToken, getAuthCookieOptions(expiresIn));
    }

    return res;
  } catch (err) {
    const mapped = toErrorResponse(err, requestId);
    return NextResponse.json(mapped.body, { status: mapped.status, headers: mapped.headers });
  }
}
