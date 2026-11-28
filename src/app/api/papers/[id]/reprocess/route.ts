import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getRuntime } from "@/shared/runtime";
import { resolveSession } from "@/shared/auth";
import { assertAuthorized } from "@/modules/identity";
import { NotFoundError, toErrorResponse } from "@/shared/errors";
import { globalRateLimiter } from "@/shared/rateLimit";

export const maxDuration = 60;

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = req.headers.get("x-request-id") ?? randomUUID();
  try {
    const { id } = await context.params;
    const runtime = getRuntime();
    const session = await resolveSession(req);

    const existing = await runtime.getPaper(id);
    if (!existing) throw new NotFoundError();

    assertAuthorized(session.membership, "paper:reprocess", {
      workspaceId: existing.workspaceId,
      ownerUserId: existing.uploadedById,
    });

    globalRateLimiter.enforce(`reprocess:${session.userId}`, 10, 60 * 60 * 1000);

    const paper = await runtime.reprocessPaper(id, session.userId);
    if (!paper) throw new NotFoundError();

    return NextResponse.json({ paper }, { headers: { "X-Request-Id": requestId } });
  } catch (err) {
    const mapped = toErrorResponse(err, requestId);
    return NextResponse.json(mapped.body, { status: mapped.status, headers: mapped.headers });
  }
}
