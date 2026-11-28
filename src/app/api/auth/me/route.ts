import { NextRequest, NextResponse } from "next/server";
import {
  AUTH_COOKIE_NAME,
  getAuthCookieOptions,
  resolveOptionalSession,
} from "@/shared/auth";

export async function GET(req: NextRequest) {
  const session = await resolveOptionalSession(req);
  if (!session) {
    const res = NextResponse.json({ authenticated: false, user: null });
    if (req.cookies.get(AUTH_COOKIE_NAME)?.value) {
      res.cookies.set(AUTH_COOKIE_NAME, "", getAuthCookieOptions(0));
    }
    return res;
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
