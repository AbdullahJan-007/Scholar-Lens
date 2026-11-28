import { NextRequest, NextResponse } from "next/server";
import {
  AUTH_COOKIE_NAME,
  getAuthCookieOptions,
  invalidateCachedSession,
} from "@/shared/auth";

export async function POST(req: NextRequest) {
  const token = req.cookies.get(AUTH_COOKIE_NAME)?.value;
  invalidateCachedSession(token);

  const res = NextResponse.json({ authenticated: false });
  res.cookies.set(AUTH_COOKIE_NAME, "", getAuthCookieOptions(0));
  return res;
}
