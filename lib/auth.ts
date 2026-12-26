import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { ensureSchemaReady, getSql, hasNeonConfig } from "@/lib/db";
import {
  getAuthSecret,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  verifySessionToken,
} from "@/lib/session-token";
import { isValidUuid, verifySameOriginRequest } from "@/lib/validation";
import type { Profile, UserRole } from "@/types/database";

export function getRolePortalInfo(role: UserRole): {
  href: string;
  label: string;
} {
  switch (role) {
    case "admin":
      return { href: "/admin", label: "Admin Console" };
    case "teacher":
      return { href: "/teacher", label: "Teacher Studio" };
    case "student":
    default:
      return { href: "/dashboard", label: "Student Dashboard" };
  }
}

export function getRoleHomePath(role: UserRole): string {
  return getRolePortalInfo(role).href;
}

export interface AuthenticatedContext {
  userId: string;
  email: string;
  role: UserRole;
  profile: Profile;
}

export function isAuthReady(): boolean {
  return hasNeonConfig() && Boolean(getAuthSecret());
}

export function getSessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_TTL_SECONDS,
  };
}

/**
 * Resolves the currently signed-in user from the signed HTTP-only cookie
 * and fetches their live profile & role from Neon.
 */
export async function getSessionUser(): Promise<AuthenticatedContext | null> {
  if (!isAuthReady()) {
    return null;
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) {
    return null;
  }

  const session = await verifySessionToken(token);
  if (!session || !isValidUuid(session.userId)) {
    return null;
  }

  await ensureSchemaReady();
  const sql = getSql();

  const rows = await sql`
    SELECT
      p.id::text,
      p.email,
      p.username,
      p.full_name,
      p.role,
      p.phone_number,
      p.created_at::text,
      p.updated_at::text,
      u.session_version
    FROM public.profiles p
    JOIN public.users u ON u.id = p.id
    WHERE p.id = ${session.userId}::uuid
    LIMIT 1
  `;

  const row = rows[0] as (Profile & { session_version?: number }) | undefined;
  if (!row) {
    return null;
  }

  const dbSessionVersion = row.session_version ?? 1;
  const tokenVersion = session.v ?? 1;
  if (tokenVersion !== dbSessionVersion) {
    return null;
  }

  const role: UserRole =
    row.role === "admin" || row.role === "teacher" || row.role === "student"
      ? row.role
      : "student";

  const { session_version: _sv, ...cleanProfile } = row;
  void _sv;

  return {
    userId: cleanProfile.id,
    email: cleanProfile.email ?? "",
    role,
    profile: { ...cleanProfile, role },
  };
}

/**
 * Server Component guard:
 * - For staff-only portals (`/admin`, `/teacher`), returns 404 Not Found when
 *   unauthenticated or lacking permission so hidden staff routes are never advertised.
 * - For student-accessible portals (`/dashboard`, `/checkout`), redirects
 *   unauthenticated visitors to `/login`.
 */
export async function requireRole(
  allowedRoles: UserRole[],
  currentPath: string
): Promise<AuthenticatedContext> {
  // Always read cookies() first so Cache Components marks protected Suspense
  // boundaries as request-time dynamic (never statically baking a redirect).
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const isStaffOnlyRoute = !allowedRoles.includes("student");

  if (!isAuthReady()) {
    if (isStaffOnlyRoute) {
      notFound();
    }
    redirect(
      `/login?notice=neon-not-configured&next=${encodeURIComponent(currentPath)}`
    );
  }

  const ctx = token ? await getSessionUser() : null;
  if (!ctx) {
    if (isStaffOnlyRoute) {
      notFound();
    }
    redirect(`/login?next=${encodeURIComponent(currentPath)}`);
  }

  if (!allowedRoles.includes(ctx.role)) {
    if (isStaffOnlyRoute) {
      notFound();
    }
    redirect(getRoleHomePath(ctx.role));
  }

  return ctx;
}

/**
 * Route Handler guard returning either the authenticated context or a JSON error.
 * Also enforces same-origin verification when a NextRequest is supplied on mutating calls.
 */
export async function requireApiRole(
  allowedRoles: UserRole[],
  request?: import("next/server").NextRequest
): Promise<{ ctx: AuthenticatedContext } | { error: NextResponse }> {
  if (request && !verifySameOriginRequest(request)) {
    return {
      error: NextResponse.json(
        { error: "Cross-origin request rejected." },
        { status: 403 }
      ),
    };
  }

  if (!isAuthReady()) {
    return {
      error: NextResponse.json(
        { error: "Neon database or AUTH_SECRET is not configured." },
        { status: 503 }
      ),
    };
  }

  const ctx = await getSessionUser();
  if (!ctx) {
    return {
      error: NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      ),
    };
  }

  if (!allowedRoles.includes(ctx.role)) {
    return {
      error: NextResponse.json(
        { error: "Insufficient permissions for this action." },
        { status: 403 }
      ),
    };
  }

  return { ctx };
}

/**
 * Returns true once at least one admin exists in Neon.
 */
export async function hasAnyAdmin(): Promise<boolean> {
  if (!hasNeonConfig()) {
    return false;
  }
  try {
    await ensureSchemaReady();
    const sql = getSql();
    const rows = await sql`
      SELECT EXISTS (
        SELECT 1 FROM public.profiles WHERE role = 'admin'
      ) AS has_admin
    `;
    return Boolean(rows[0]?.has_admin);
  } catch {
    return false;
  }
}
