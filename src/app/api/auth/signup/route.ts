import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AUTH_COOKIE_NAME, deriveUserWorkspaceId, getSupabaseAuthClient } from "@/shared/auth";
import { isDatabaseConfigured } from "@/shared/prisma";
import { ensureDbUserAndWorkspace } from "@/shared/persistence";
import { DependencyUnavailableError, ValidationError, toErrorResponse } from "@/shared/errors";

const signupSchema = z
  .object({
    name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
    email: z.string().trim().email("Please enter a valid academic email"),
    password: z.string().min(6, "Password must be at least 6 characters").max(128),
  })
  .strict();

export async function POST(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? randomUUID();
  try {
    const body: unknown = await req.json();
    const parsed = signupSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.flatten().fieldErrors);
    }

    const supabase = getSupabaseAuthClient();
    if (!supabase) {
      throw new DependencyUnavailableError("supabase-auth");
    }

    const { data, error } = await supabase.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: {
        data: { name: parsed.data.name },
      },
    });

    if (error || !data.user) {
      return NextResponse.json(
        {
          type: "signup_failed",
          title: error?.message ?? "Unable to create account.",
          status: 400,
          requestId,
        },
        { status: 400, headers: { "X-Request-Id": requestId } },
      );
    }

    const userId = `usr_${data.user.id.replace(/[^a-zA-Z0-9]/g, "").slice(0, 14)}`;
    const workspaceId = deriveUserWorkspaceId(data.user.id);
    const workspaceName = `${parsed.data.name}'s Research Lab`;

    if (isDatabaseConfigured()) {
      await ensureDbUserAndWorkspace({
        userId,
        email: parsed.data.email,
        name: parsed.data.name,
        workspaceId,
        workspaceName,
      });
    }

    const requiresEmailConfirmation = !data.session;
    const res = NextResponse.json(
      {
        authenticated: Boolean(data.session),
        requiresEmailConfirmation,
        user: {
          id: userId,
          email: parsed.data.email,
          name: parsed.data.name,
          workspaceId,
          workspaceName,
        },
      },
      { status: 201, headers: { "X-Request-Id": requestId } },
    );

    if (data.session?.access_token) {
      res.cookies.set(AUTH_COOKIE_NAME, data.session.access_token, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 60 * 24 * 7,
      });
    }

    return res;
  } catch (err) {
    const mapped = toErrorResponse(err, requestId);
    return NextResponse.json(mapped.body, { status: mapped.status, headers: mapped.headers });
  }
}
