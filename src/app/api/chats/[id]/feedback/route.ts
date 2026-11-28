import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getRuntime } from "@/shared/runtime";
import { resolveSession } from "@/shared/auth";
import { assertAuthorized } from "@/modules/identity";
import { NotFoundError, ValidationError, toErrorResponse } from "@/shared/errors";

const feedbackSchema = z
  .object({
    messageId: z.string().min(1),
    rating: z.enum(["UP", "DOWN"]),
    reason: z.string().trim().max(300).optional(),
  })
  .strict();

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = req.headers.get("x-request-id") ?? randomUUID();
  try {
    const { id: paperId } = await context.params;
    const runtime = getRuntime();
    const session = await resolveSession(req);

    const paper = await runtime.getPaper(paperId);
    if (!paper) throw new NotFoundError();

    assertAuthorized(session.membership, "paper:read", {
      workspaceId: paper.workspaceId,
      ownerUserId: paper.uploadedById,
    });

    const body: unknown = await req.json();
    const parsed = feedbackSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.flatten().fieldErrors);
    }

    await runtime.setMessageFeedback(
      parsed.data.messageId,
      parsed.data.rating,
      parsed.data.reason,
    );

    return NextResponse.json(
      { saved: true, messageId: parsed.data.messageId, rating: parsed.data.rating },
      { headers: { "X-Request-Id": requestId } },
    );
  } catch (err) {
    const mapped = toErrorResponse(err, requestId);
    return NextResponse.json(mapped.body, { status: mapped.status, headers: mapped.headers });
  }
}
