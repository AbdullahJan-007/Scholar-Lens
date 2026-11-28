import { NextRequest, NextResponse } from "next/server";
import { resolveSession } from "@/shared/auth";

export async function GET(req: NextRequest) {
  const session = await resolveSession(req);
  return NextResponse.json({
    authenticated: session.authenticated,
    user: {
      id: session.userId,
      email: session.email,
      name: session.name,
      workspaceId: session.workspaceId,
      workspaceName: session.workspaceName,
    },
  });
}
