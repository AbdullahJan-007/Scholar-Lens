import { NextRequest, NextResponse } from "next/server";
import { resolveOptionalSession } from "@/shared/auth";

export async function GET(req: NextRequest) {
  const session = await resolveOptionalSession(req);
  if (!session) {
    return NextResponse.json({ authenticated: false, user: null });
  }

  return NextResponse.json({
    authenticated: true,
    user: {
      id: session.userId,
      email: session.email,
      name: session.name,
      workspaceId: session.workspaceId,
      workspaceName: session.workspaceName,
    },
  });
}
