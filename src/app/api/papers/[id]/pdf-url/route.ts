import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getRuntime } from "@/shared/runtime";
import { resolveSession } from "@/shared/auth";
import { assertAuthorized } from "@/modules/identity";
import { NotFoundError, toErrorResponse } from "@/shared/errors";

export async function GET(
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

    try {
      const signed = await runtime.storage.getSignedDownloadUrl(paper.fileKey, 300);
      const available = signed.url.startsWith("http");
      return NextResponse.json(
        {
          available,
          url: available ? signed.url : null,
          expiresAt: signed.expiresAt,
        },
        { headers: { "X-Request-Id": requestId } },
      );
    } catch {
      return NextResponse.json(
        { available: false, url: null, expiresAt: null },
        { headers: { "X-Request-Id": requestId } },
      );
    }
  } catch (err) {
    const mapped = toErrorResponse(err, requestId);
    return NextResponse.json(mapped.body, { status: mapped.status, headers: mapped.headers });
  }
}
