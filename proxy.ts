import { NextResponse, type NextRequest } from "next/server";
import { isAuthReady } from "@/lib/auth";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/session-token";

const STUDENT_PROTECTED_PREFIXES = ["/dashboard", "/checkout", "/settings"];
const STAFF_PROTECTED_PREFIXES = ["/teacher", "/admin"];

function matchesPrefix(pathname: string, prefixes: string[]): boolean {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function rewriteNotFound(request: NextRequest): NextResponse {
  const response = NextResponse.rewrite(new URL("/__not_found", request.url));
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

/**
 * Performs fast optimistic session-cookie checks before protected pages render.
 * Returns HTTP 404 for unauthenticated or non-staff requests to `/admin` and
 * `/teacher` so staff routes are never advertised. Authoritative database checks
 * still run inside every page's `requireRole()` and API's `requireApiRole()`.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const isStaffRoute = matchesPrefix(pathname, STAFF_PROTECTED_PREFIXES);
  const isStudentRoute = matchesPrefix(pathname, STUDENT_PROTECTED_PREFIXES);

  if (!isStaffRoute && !isStudentRoute) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const authReady = isAuthReady();
  const session = authReady && token ? await verifySessionToken(token) : null;

  if (isStaffRoute) {
    if (!authReady || !session) {
      return rewriteNotFound(request);
    }

    if (
      (pathname === "/admin" || pathname.startsWith("/admin/")) &&
      session.r !== undefined &&
      session.r !== "admin"
    ) {
      return rewriteNotFound(request);
    }

    if (
      (pathname === "/teacher" || pathname.startsWith("/teacher/")) &&
      session.r !== undefined &&
      session.r !== "teacher" &&
      session.r !== "admin"
    ) {
      return rewriteNotFound(request);
    }

    const response = NextResponse.next();
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return response;
  }

  if (!authReady) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("notice", "neon-not-configured");
    loginUrl.searchParams.set("next", pathname);
    const response = NextResponse.redirect(loginUrl);
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return response;
  }

  if (!session) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("next", pathname);
    const response = NextResponse.redirect(loginUrl);
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return response;
  }

  const response = NextResponse.next();
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api/webhooks|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
