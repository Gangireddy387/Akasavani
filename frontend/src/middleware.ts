import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { safeNextPath } from "./shared/utils/safeNextPath";
import { isGuestPath } from "./shared/guest/guestRoutes";

const SESSION_COOKIE = "akasavani_session";

/**
 * Edge gate for authenticated app routes — prevents unauthenticated paint of `/app/*`.
 * Guest pages (local feed and public service boards) stay open for visitors.
 * The cookie is a non-secret session flag. The API still validates the access JWT.
 */
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasSession = Boolean(request.cookies.get(SESSION_COOKIE)?.value);

  if (pathname.startsWith("/app") && !hasSession && !isGuestPath(pathname)) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(login);
  }

  if (
    (pathname === "/login" || pathname === "/register" || pathname === "/forgot-password") &&
    hasSession
  ) {
    const next = safeNextPath(request.nextUrl.searchParams.get("next"));
    return NextResponse.redirect(new URL(next, request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/app/:path*", "/login", "/register", "/forgot-password"],
};
