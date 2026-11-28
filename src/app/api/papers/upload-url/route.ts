import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getRuntime } from "@/shared/runtime";
import { resolveSession } from "@/shared/auth";
import { assertAuthorized } from "@/modules/identity";
import { buildPaperStorageKey } from "@/shared/adapters/storage";
import {
  DuplicatePaperError,
  FileTooLargeError,
  ValidationError,
  toErrorResponse,
} from "@/shared/errors";
import { getEnv } from "@/shared/env";
import { globalRateLimiter } from "@/shared/rateLimit";

const uploadUrlSchema = z
  .object({
    fileName: z.string().min(1),
    sizeBytes: z.number().int().positive(),
    sha256: z.string().min(32),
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

    const body: unknown = await req.json();
    const parsed = uploadUrlSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.flatten().fieldErrors);
    }

    const env = getEnv();
    if (parsed.data.sizeBytes > env.MAX_PDF_SIZE_BYTES) {
      throw new FileTooLargeError(env.MAX_PDF_SIZE_BYTES);
    }

    const runtime = getRuntime();
    const dup = await runtime.findDuplicatePaper(workspaceId, parsed.data.sha256);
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
