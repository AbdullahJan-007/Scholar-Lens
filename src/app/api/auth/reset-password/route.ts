import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAuthClient } from "@/shared/auth";
import { getEnv } from "@/shared/env";
import {
  DependencyUnavailableError,
  ValidationError,
  readJsonBody,
  toErrorResponse,
} from "@/shared/errors";
import { globalRateLimiter } from "@/shared/rateLimit";

const resetSchema = z
  .object({
    email: z.string().trim().email("Please enter a valid email address"),
  })
  .strict();

export async function POST(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? randomUUID();
  try {
    const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    globalRateLimiter.enforce(`auth-reset:${clientIp}`, 5, 15 * 60 * 1000);

    const body = await readJsonBody(req);
    const parsed = resetSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.flatten().fieldErrors);
    }

    const supabase = getSupabaseAuthClient();
    if (!supabase) {
      throw new DependencyUnavailableError("supabase-auth");
    }

    const env = getEnv();
    const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email.toLowerCase(), {
      redirectTo: `${env.APP_URL}/sign-in`,
    });

    if (error) {
      return NextResponse.json(
        { type: "reset_failed", title: error.message, status: 400, requestId },
        { status: 400, headers: { "X-Request-Id": requestId } },
      );
    }

    return NextResponse.json(
      {
        sent: true,
        message: "If an account exists for that email, a password reset link has been sent.",
      },
      { headers: { "X-Request-Id": requestId } },
    );
  } catch (err) {
    const mapped = toErrorResponse(err, requestId);
    return NextResponse.json(mapped.body, { status: mapped.status, headers: mapped.headers });
  }
}
