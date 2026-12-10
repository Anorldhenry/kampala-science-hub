import { NextResponse, type NextRequest } from "next/server";
import { getRoleHomePath, isAuthReady } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/session-token";
import type { UserRole } from "@/types/database";

const PROTECTED_PREFIXES = ["/dashboard", "/checkout", "/teacher", "/admin"];
const AUTH_PAGES = ["/login", "/signup"];

function matchesPrefix(pathname: string, prefixes: string[]): boolean {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isProtected = matchesPrefix(pathname, PROTECTED_PREFIXES);
  const isAuthPage = matchesPrefix(pathname, AUTH_PAGES);

  if (!isProtected && !isAuthPage) {
    return NextResponse.next();
  }

  if (!isAuthReady()) {
    if (isProtected) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/login";
      loginUrl.searchParams.set("notice", "neon-not-configured");
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = token ? await verifySessionToken(token) : null;

  if (!session) {
    if (isProtected) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/login";
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next();
  }

  let role: UserRole | null = null;
  try {
    await ensureSchemaReady();
    const sql = getSql();
    const rows = await sql`
      SELECT role
      FROM public.profiles
      WHERE id = ${session.userId}
      LIMIT 1
    `;
    const rawRole = rows[0]?.role;
    if (rawRole === "admin" || rawRole === "teacher" || rawRole === "student") {
      role = rawRole;
    }
  } catch {
    role = null;
  }

  if (!role) {
    const response = isProtected
      ? NextResponse.redirect(
          new URL(`/login?next=${encodeURIComponent(pathname)}`, request.url)
        )
      : NextResponse.next();
    response.cookies.set(SESSION_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: process.env.NODE_ENV === "production",
      maxAge: 0,
    });
    return response;
  }

  if (isAuthPage) {
    const target = request.nextUrl.clone();
    target.pathname = getRoleHomePath(role);
    target.search = "";
    return NextResponse.redirect(target);
  }

  if (
    (pathname === "/admin" || pathname.startsWith("/admin/")) &&
    role !== "admin"
  ) {
    const target = request.nextUrl.clone();
    target.pathname = getRoleHomePath(role);
    return NextResponse.redirect(target);
  }

  if (
    (pathname === "/teacher" || pathname.startsWith("/teacher/")) &&
    role !== "teacher" &&
    role !== "admin"
  ) {
    const target = request.nextUrl.clone();
    target.pathname = "/dashboard";
    return NextResponse.redirect(target);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api/webhooks|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
