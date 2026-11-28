import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getRuntime } from "@/shared/runtime";
import { ensureSessionProvisioned, resolveSession } from "@/shared/auth";
import { assertAuthorized } from "@/modules/identity";
import {
  DuplicatePaperError,
  FileTooLargeError,
  UnsupportedMediaTypeError,
  ValidationError,
  toErrorResponse,
} from "@/shared/errors";
import { getEnv } from "@/shared/env";
import { globalRateLimiter } from "@/shared/rateLimit";

export const maxDuration = 60; // Allow up to 60 seconds for PDF processing

export async function POST(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? randomUUID();
  try {
    const session = await resolveSession(req);
    const workspaceId = req.headers.get("x-workspace-id") ?? session.workspaceId;
    assertAuthorized(session.membership, "paper:upload", { workspaceId });

    globalRateLimiter.enforce(`upload:${session.userId}`, 20, 60 * 60 * 1000);

    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw new ValidationError({ file: "PDF file is required" });
    }

    const env = getEnv();
    if (file.size > env.MAX_PDF_SIZE_BYTES) {
      throw new FileTooLargeError(env.MAX_PDF_SIZE_BYTES);
    }

    if (file.type && file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      throw new UnsupportedMediaTypeError();
    }

    await ensureSessionProvisioned(session);

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const runtime = getRuntime();
    const { paper, duplicate } = await runtime.ingestUploadedPdf({
      workspaceId,
      userId: session.userId,
      originalName: file.name,
      buffer,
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
