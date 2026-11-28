import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getRuntime } from "@/shared/runtime";
import { resolveSession } from "@/shared/auth";
import { assertAuthorized } from "@/modules/identity";
import {
  DuplicatePaperError,
  ValidationError,
  toErrorResponse,
} from "@/shared/errors";
import { globalRateLimiter } from "@/shared/rateLimit";

export const maxDuration = 60; // Allow up to 60 seconds for large PDF parsing & embedding generation

const completeSchema = z
  .object({
    paperId: z.string().min(1),
    fileKey: z.string().min(1),
    originalName: z.string().min(1),
    sha256: z.string().min(32),
    sizeBytes: z.number().int().positive(),
  })
  .strict();

export async function POST(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? randomUUID();
  try {
    const session = await resolveSession(req);
    const workspaceId = req.headers.get("x-workspace-id") ?? session.workspaceId;
    assertAuthorized(session.membership, "paper:upload", { workspaceId });

    globalRateLimiter.enforce(`complete-upload:${session.userId}`, 60, 60 * 60 * 1000);

    const body: unknown = await req.json();
    const parsed = completeSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.flatten().fieldErrors);
    }

    const runtime = getRuntime();
    const { paper, duplicate } = await runtime.ingestDirectUploadedPdf({
      paperId: parsed.data.paperId,
      workspaceId,
      userId: session.userId,
      originalName: parsed.data.originalName,
      fileKey: parsed.data.fileKey,
      fileHash: parsed.data.sha256,
      fileSizeBytes: parsed.data.sizeBytes,
    });

    if (duplicate) {
      throw new DuplicatePaperError(duplicate.id);
    }

    return NextResponse.json(
      { paper },
      { status: 201, headers: { "X-Request-Id": requestId } },
    );
  } catch (err) {
    const mapped = toErrorResponse(err, requestId);
    return NextResponse.json(mapped.body, { status: mapped.status, headers: mapped.headers });
  }
}
