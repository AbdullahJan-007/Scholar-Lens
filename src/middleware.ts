import { NextResponse, type NextRequest } from "next/server";

const PROTECTED_PREFIXES = ["/library", "/papers", "/insights", "/compare", "/pipeline"];
const AUTH_COOKIE_NAME = "sl_access_token";

/**
 * Edge-safe JWT expiry inspection (does not verify signature — API routes verify
 * via Supabase Auth). Prevents redirect loops when an expired access token cookie
 * is still present in the browser.
 */
function hasUnexpiredJwt(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[1]) return false;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded)) as { exp?: unknown };
    if (typeof payload.exp !== "number") return true;
    // Require at least 10s remaining before expiry
    return payload.exp * 1000 > Date.now() + 10_000;
  } catch {
    return false;
  }
}

function clearAuthCookie(res: NextResponse): NextResponse {
  res.cookies.set(AUTH_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const rawToken = req.cookies.get(AUTH_COOKIE_NAME)?.value;
  const hasValidToken = hasUnexpiredJwt(rawToken);
  const hasStaleCookie = Boolean(rawToken) && !hasValidToken;

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  if (isProtected && !hasValidToken) {
    const signInUrl = req.nextUrl.clone();
    signInUrl.pathname = "/sign-in";
    signInUrl.searchParams.set("next", pathname);
    const res = NextResponse.redirect(signInUrl);
    return hasStaleCookie ? clearAuthCookie(res) : res;
  }

  if (pathname === "/sign-in") {
    if (hasValidToken) {
      const libraryUrl = req.nextUrl.clone();
      libraryUrl.pathname = "/library";
      libraryUrl.search = "";
      return NextResponse.redirect(libraryUrl);
    }
    if (hasStaleCookie) {
      return clearAuthCookie(NextResponse.next());
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/library/:path*", "/papers/:path*", "/insights/:path*", "/compare/:path*", "/pipeline/:path*", "/sign-in"],
};
