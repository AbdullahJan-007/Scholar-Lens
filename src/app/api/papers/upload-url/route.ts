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
  UnsupportedMediaTypeError,
  ValidationError,
  readJsonBody,
  toErrorResponse,
} from "@/shared/errors";
import { getEnv } from "@/shared/env";
import { globalRateLimiter } from "@/shared/rateLimit";

const uploadUrlSchema = z
  .object({
    fileName: z.string().trim().min(1).max(255),
    sizeBytes: z.number().int().positive(),
    sha256: z.string().regex(/^[a-fA-F0-9]{64}$/, "sha256 must be a valid 64-character hex digest"),
    contentType: z.string().default("application/pdf"),
  })
  .strict();

/**
 * Generates a signed upload URL (Supabase Storage / S3).
 * Browser uploads directly to storage, completely bypassing Vercel's 4.5MB request limit.
 */
export async function POST(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? randomUUID();
  try {
    const session = await resolveSession(req);
    const workspaceId = req.headers.get("x-workspace-id") ?? session.workspaceId;
    assertAuthorized(session.membership, "paper:upload", { workspaceId });

    globalRateLimiter.enforce(`upload-url:${session.userId}`, 30, 60 * 60 * 1000);

    const body = await readJsonBody(req);
    const parsed = uploadUrlSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.flatten().fieldErrors);
    }

    if (parsed.data.contentType !== "application/pdf") {
      throw new UnsupportedMediaTypeError();
    }

    const env = getEnv();
    if (parsed.data.sizeBytes > env.MAX_PDF_SIZE_BYTES) {
      throw new FileTooLargeError(env.MAX_PDF_SIZE_BYTES);
    }

    await ensureSessionProvisioned(session);

    const runtime = getRuntime();
    const normalizedHash = parsed.data.sha256.toLowerCase();
    const dup = await runtime.findDuplicatePaper(workspaceId, normalizedHash);
    if (dup) {
      throw new DuplicatePaperError(dup.id);
    }

    const paperId = `pap_${randomUUID().slice(0, 10)}`;
    const fileKey = buildPaperStorageKey(workspaceId, paperId);

    const signed = await runtime.storage.getSignedUploadUrl(
      fileKey,
      parsed.data.contentType,
      parsed.data.sizeBytes,
      300,
    );

    return NextResponse.json(
      {
        paperId,
        fileKey,
        uploadUrl: signed.url,
        expiresAt: signed.expiresAt,
      },
      { status: 201, headers: { "X-Request-Id": requestId } },
    );
  } catch (err) {
    const mapped = toErrorResponse(err, requestId);
    return NextResponse.json(mapped.body, { status: mapped.status, headers: mapped.headers });
  }
}
