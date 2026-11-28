import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AUTH_COOKIE_NAME, deriveUserWorkspaceId, getSupabaseAuthClient } from "@/shared/auth";
import { isDatabaseConfigured } from "@/shared/prisma";
import { ensureDbUserAndWorkspace } from "@/shared/persistence";
import { DependencyUnavailableError, ValidationError, toErrorResponse } from "@/shared/errors";

const loginSchema = z
  .object({
    email: z.string().trim().email("Please enter a valid email address"),
    password: z.string().min(6, "Password must be at least 6 characters"),
  })
  .strict();

export async function POST(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? randomUUID();
  try {
    const body: unknown = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.flatten().fieldErrors);
    }

    const supabase = getSupabaseAuthClient();
    if (!supabase) {
      throw new DependencyUnavailableError("supabase-auth");
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: parsed.data.email,
      password: parsed.data.password,
    });

    if (error || !data.session || !data.user) {
      return NextResponse.json(
        {
          type: "authentication_failed",
          title: error?.message ?? "Invalid email or password.",
          status: 401,
          requestId,
        },
        { status: 401, headers: { "X-Request-Id": requestId } },
      );
    }

    const userId = `usr_${data.user.id.replace(/[^a-zA-Z0-9]/g, "").slice(0, 14)}`;
    const email = data.user.email ?? parsed.data.email;
    const name =
      typeof data.user.user_metadata?.name === "string" && data.user.user_metadata.name.trim()
        ? data.user.user_metadata.name.trim()
        : email.split("@")[0] || "Researcher";
    const workspaceId = deriveUserWorkspaceId(data.user.id);
    const workspaceName = `${name}'s Research Lab`;

    if (isDatabaseConfigured()) {
      await ensureDbUserAndWorkspace({
        userId,
        email,
        name,
        workspaceId,
        workspaceName,
      });
    }

    const res = NextResponse.json(
      {
        authenticated: true,
        user: { id: userId, email, name, workspaceId, workspaceName },
      },
      { headers: { "X-Request-Id": requestId } },
    );

    res.cookies.set(AUTH_COOKIE_NAME, data.session.access_token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return res;
  } catch (err) {
    const mapped = toErrorResponse(err, requestId);
    return NextResponse.json(mapped.body, { status: mapped.status, headers: mapped.headers });
  }
}
