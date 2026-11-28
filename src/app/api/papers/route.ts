import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getRuntime } from "@/shared/runtime";
import { resolveSession } from "@/shared/auth";
import { assertAuthorized } from "@/modules/identity";
import { toErrorResponse } from "@/shared/errors";

export async function GET(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? randomUUID();
  try {
    const runtime = getRuntime();
    const session = await resolveSession(req);
    const workspaceId = req.headers.get("x-workspace-id") ?? session.workspaceId;
    assertAuthorized(session.membership, "paper:read", { workspaceId });

    const statusFilter = req.nextUrl.searchParams.get("status");
    const q = (req.nextUrl.searchParams.get("q") ?? "").toLowerCase().trim();

    let items = await runtime.listPapers(workspaceId);

    if (statusFilter && statusFilter !== "ALL") {
      items = items.filter((p) => p.status === statusFilter);
    }

    if (q) {
      items = items.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.authors.some((a) => a.toLowerCase().includes(q)) ||
          (p.doi ?? "").toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q),
      );
    }

    return NextResponse.json(
      { items, total: items.length, nextCursor: null },
      { headers: { "X-Request-Id": requestId } },
    );
  } catch (err) {
    const mapped = toErrorResponse(err, requestId);
    return NextResponse.json(mapped.body, { status: mapped.status, headers: mapped.headers });
  }
}
