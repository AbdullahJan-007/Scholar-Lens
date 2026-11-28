import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getRuntime } from "@/shared/runtime";
import { resolveSession } from "@/shared/auth";
import { assertAuthorized } from "@/modules/identity";
import { NotFoundError, ValidationError, toErrorResponse } from "@/shared/errors";

const paperLinkSchema = z.object({ paperId: z.string().min(1) }).strict();

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = req.headers.get("x-request-id") ?? randomUUID();
  try {
    const { id: collectionId } = await context.params;
    const runtime = getRuntime();
    const session = await resolveSession(req);
    assertAuthorized(session.membership, "paper:upload", { workspaceId: session.workspaceId });

    const body: unknown = await req.json();
    const parsed = paperLinkSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.flatten().fieldErrors);
    }

    const paper = await runtime.getPaper(parsed.data.paperId);
    if (!paper) throw new NotFoundError();
    assertAuthorized(session.membership, "paper:read", {
      workspaceId: paper.workspaceId,
      ownerUserId: paper.uploadedById,
    });

    await runtime.addPaperToCollection(collectionId, paper.id);
    return NextResponse.json({ linked: true, collectionId, paperId: paper.id }, { headers: { "X-Request-Id": requestId } });
  } catch (err) {
    const mapped = toErrorResponse(err, requestId);
    return NextResponse.json(mapped.body, { status: mapped.status, headers: mapped.headers });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = req.headers.get("x-request-id") ?? randomUUID();
  try {
    const { id: collectionId } = await context.params;
    const runtime = getRuntime();
    const session = await resolveSession(req);
    assertAuthorized(session.membership, "paper:upload", { workspaceId: session.workspaceId });

    const paperId = req.nextUrl.searchParams.get("paperId");
    if (!paperId) {
      throw new ValidationError({ paperId: "paperId query parameter is required" });
    }

    await runtime.removePaperFromCollection(collectionId, paperId);
    return NextResponse.json({ removed: true, collectionId, paperId }, { headers: { "X-Request-Id": requestId } });
  } catch (err) {
    const mapped = toErrorResponse(err, requestId);
    return NextResponse.json(mapped.body, { status: mapped.status, headers: mapped.headers });
  }
}
