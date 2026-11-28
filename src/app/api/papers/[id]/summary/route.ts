import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getRuntime } from "@/shared/runtime";
import { resolveSession } from "@/shared/auth";
import { assertAuthorized } from "@/modules/identity";
import { NotFoundError, PaperNotReadyError, toErrorResponse } from "@/shared/errors";
import { generateStructuredSummary } from "@/modules/summary";
import { globalRateLimiter } from "@/shared/rateLimit";

export const maxDuration = 60; // Allow sufficient duration for multi-section summary generation

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = req.headers.get("x-request-id") ?? randomUUID();
  try {
    const { id } = await context.params;
    const runtime = getRuntime();
    const session = await resolveSession(req);

    const paper = await runtime.getPaper(id);
    if (!paper) throw new NotFoundError();

    assertAuthorized(session.membership, "paper:read", {
      workspaceId: paper.workspaceId,
      ownerUserId: paper.uploadedById,
    });

    if (paper.status !== "READY") {
      throw new PaperNotReadyError(paper.status);
    }

    const cached = await runtime.getSummary(paper.id);
    if (cached) {
      return NextResponse.json(
        { summary: cached, cached: true },
        { headers: { "X-Request-Id": requestId } },
      );
    }

    globalRateLimiter.enforce(`summary:${session.userId}`, 20, 60 * 60 * 1000);

    const summary = await generateStructuredSummary(paper.workspaceId, paper.id, {
      llm: runtime.llm,
      embedder: runtime.embedder,
      vectorSource: runtime.vectorSource,
    });

    await runtime.saveSummary(paper.id, summary);

    return NextResponse.json(
      { summary, cached: false },
      { headers: { "X-Request-Id": requestId } },
    );
  } catch (err) {
    const mapped = toErrorResponse(err, requestId);
    return NextResponse.json(mapped.body, { status: mapped.status, headers: mapped.headers });
  }
}
