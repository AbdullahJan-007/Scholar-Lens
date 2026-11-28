import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getRuntime } from "@/shared/runtime";
import { ensureSessionProvisioned, resolveSession } from "@/shared/auth";
import { assertAuthorized } from "@/modules/identity";
import { askGroundedQuestion } from "@/modules/chat";
import {
  NotFoundError,
  PaperNotReadyError,
  ValidationError,
  readJsonBody,
  toErrorResponse,
} from "@/shared/errors";
import { globalRateLimiter } from "@/shared/rateLimit";

export const maxDuration = 60; // Allow sufficient duration for LLM inference & citation verification

const askSchema = z
  .object({
    question: z.string().trim().min(2, "Question is too short").max(2000, "Question exceeds 2000 characters"),
  })
  .strict();

export async function GET(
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

    const history = await runtime.getChatMessages(paperId, paper.workspaceId, session.userId);

    return NextResponse.json(
      { messages: history },
      { headers: { "X-Request-Id": requestId } },
    );
  } catch (err) {
    const mapped = toErrorResponse(err, requestId);
    return NextResponse.json(mapped.body, { status: mapped.status, headers: mapped.headers });
  }
}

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

    if (paper.status !== "READY") {
      throw new PaperNotReadyError(paper.status);
    }

    globalRateLimiter.enforce(`qa:${session.userId}`, 30, 60 * 1000);

    const body = await readJsonBody(req);
    const parsed = askSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.flatten().fieldErrors);
    }

    await ensureSessionProvisioned(session);

    const userMsg = {
      id: `msg_${randomUUID().slice(0, 8)}`,
      paperId,
      workspaceId: paper.workspaceId,
      userId: session.userId,
      role: "USER" as const,
      content: parsed.data.question,
      citations: [],
      createdAt: new Date().toISOString(),
    };

    const threshold = runtime.embedder.name === "deterministic-hash" ? 0.1 : 0.6;

    const result = await askGroundedQuestion(
      {
        workspaceId: paper.workspaceId,
        paperIds: [paperId],
        question: parsed.data.question,
        similarityThreshold: threshold,
      },
      {
        llm: runtime.llm,
        embedder: runtime.embedder,
        vectorSource: runtime.vectorSource,
      },
    );

    const assistantMsg = {
      id: `msg_${randomUUID().slice(0, 8)}`,
      paperId,
      workspaceId: paper.workspaceId,
      userId: session.userId,
      role: "ASSISTANT" as const,
      content: result.answer,
      citations: result.citations,
      confidence: result.confidence,
      insufficientEvidence: result.insufficientEvidence,
      latencyMs: result.usage.latencyMs,
      createdAt: new Date().toISOString(),
    };

    await runtime.appendChatMessages(paperId, paper.title, paper.workspaceId, session.userId, [
      userMsg,
      assistantMsg,
    ]);

    return NextResponse.json(
      {
        messageId: assistantMsg.id,
        answer: result.answer,
        confidence: result.confidence,
        insufficientEvidence: result.insufficientEvidence,
        citations: result.citations,
        metrics: result.metrics,
        usage: result.usage,
      },
      { headers: { "X-Request-Id": requestId } },
    );
  } catch (err) {
    const mapped = toErrorResponse(err, requestId);
    return NextResponse.json(mapped.body, { status: mapped.status, headers: mapped.headers });
  }
}
