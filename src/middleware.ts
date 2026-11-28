import { NextResponse, type NextRequest } from "next/server";

const PROTECTED_PREFIXES = ["/library", "/papers", "/insights", "/compare", "/pipeline"];
const AUTH_COOKIE_NAME = "sl_access_token";

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const hasToken = Boolean(req.cookies.get(AUTH_COOKIE_NAME)?.value);

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  if (isProtected && !hasToken) {
    const signInUrl = req.nextUrl.clone();
    signInUrl.pathname = "/sign-in";
    signInUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(signInUrl);
  }

  if (pathname === "/sign-in" && hasToken) {
    const libraryUrl = req.nextUrl.clone();
    libraryUrl.pathname = "/library";
    libraryUrl.search = "";
    return NextResponse.redirect(libraryUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/library/:path*", "/papers/:path*", "/insights/:path*", "/compare/:path*", "/pipeline/:path*", "/sign-in"],
};
