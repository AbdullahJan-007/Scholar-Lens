import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getRuntime } from "@/shared/runtime";
import { ensureSessionProvisioned, resolveSession } from "@/shared/auth";
import { assertAuthorized } from "@/modules/identity";
import { ValidationError, readJsonBody, toErrorResponse } from "@/shared/errors";

const createCollectionSchema = z
  .object({
    name: z.string().trim().min(1, "Collection name is required").max(80),
    description: z.string().trim().max(240).optional(),
  })
  .strict();

export async function GET(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? randomUUID();
  try {
    const runtime = getRuntime();
    const session = await resolveSession(req);
    assertAuthorized(session.membership, "paper:read", { workspaceId: session.workspaceId });

    const items = await runtime.listCollections(session.workspaceId);
    return NextResponse.json({ items }, { headers: { "X-Request-Id": requestId } });
  } catch (err) {
    const mapped = toErrorResponse(err, requestId);
    return NextResponse.json(mapped.body, { status: mapped.status, headers: mapped.headers });
  }
}

export async function POST(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? randomUUID();
  try {
    const runtime = getRuntime();
    const session = await resolveSession(req);
    assertAuthorized(session.membership, "collection:manage", { workspaceId: session.workspaceId });

    const body = await readJsonBody(req);
    const parsed = createCollectionSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.flatten().fieldErrors);
    }

    await ensureSessionProvisioned(session);

    const collection = await runtime.createCollection({
      workspaceId: session.workspaceId,
      name: parsed.data.name,
      description: parsed.data.description,
    });

    return NextResponse.json(
      { collection },
      { status: 201, headers: { "X-Request-Id": requestId } },
    );
  } catch (err) {
    const mapped = toErrorResponse(err, requestId);
    return NextResponse.json(mapped.body, { status: mapped.status, headers: mapped.headers });
  }
}
