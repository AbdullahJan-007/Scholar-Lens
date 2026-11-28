import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getRuntime } from "@/shared/runtime";
import { ensureSessionProvisioned, resolveSession } from "@/shared/auth";
import { assertAuthorized } from "@/modules/identity";
import { buildPaperStorageKey } from "@/shared/adapters/storage";
import {
  DuplicatePaperError,
  FileTooLargeError,
  ValidationError,
  readJsonBody,
  toErrorResponse,
} from "@/shared/errors";
import { getEnv } from "@/shared/env";
import { globalRateLimiter } from "@/shared/rateLimit";

export const maxDuration = 60; // Allow up to 60 seconds for large PDF parsing & embedding generation

const completeSchema = z
  .object({
    paperId: z.string().regex(/^pap_[a-zA-Z0-9_-]{6,32}$/, "Invalid paperId format"),
    fileKey: z.string().min(1),
    originalName: z.string().trim().min(1).max(255),
    sha256: z.string().regex(/^[a-fA-F0-9]{64}$/, "sha256 must be a valid 64-character hex digest"),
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

    const body = await readJsonBody(req);
    const parsed = completeSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.flatten().fieldErrors);
    }

    const env = getEnv();
    if (parsed.data.sizeBytes > env.MAX_PDF_SIZE_BYTES) {
      throw new FileTooLargeError(env.MAX_PDF_SIZE_BYTES);
    }

    // SEC-01/SEC-05: Prevent cross-workspace object key injection — fileKey MUST match
    // the exact canonical key for this workspace & paperId.
    const expectedFileKey = buildPaperStorageKey(workspaceId, parsed.data.paperId);
    if (parsed.data.fileKey !== expectedFileKey) {
      throw new ValidationError({ fileKey: ["Invalid storage key for this workspace"] });
    }

    await ensureSessionProvisioned(session);

    const runtime = getRuntime();
    const { paper, duplicate } = await runtime.ingestDirectUploadedPdf({
      paperId: parsed.data.paperId,
      workspaceId,
      userId: session.userId,
      originalName: parsed.data.originalName,
      fileKey: expectedFileKey,
      fileHash: parsed.data.sha256.toLowerCase(),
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
