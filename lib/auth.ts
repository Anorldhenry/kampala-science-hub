import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { ensureSchemaReady, getSql, hasNeonConfig } from "@/lib/db";
import {
  getAuthSecret,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  verifySessionToken,
} from "@/lib/session-token";
import type { Profile, UserRole } from "@/types/database";

export function getRoleHomePath(role: UserRole): string {
  switch (role) {
    case "admin":
      return "/admin";
    case "teacher":
      return "/teacher";
    case "student":
    default:
      return "/dashboard";
  }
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
  if (!session) {
    return null;
  }

  await ensureSchemaReady();
  const sql = getSql();

  const rows = await sql`
    SELECT
      id::text,
      email,
      full_name,
      role,
      phone_number,
      created_at::text,
      updated_at::text
    FROM public.profiles
    WHERE id = ${session.userId}
    LIMIT 1
  `;

  const row = rows[0] as Profile | undefined;
  if (!row) {
    return null;
  }

  const role: UserRole =
    row.role === "admin" || row.role === "teacher" || row.role === "student"
      ? row.role
      : "student";

  return {
    userId: row.id,
    email: row.email ?? "",
    role,
    profile: { ...row, role },
  };
}

/**
 * Server Component guard: redirects unauthenticated users to /login
 * and unauthorized roles to their home portal.
 */
export async function requireRole(
  allowedRoles: UserRole[],
  currentPath: string
): Promise<AuthenticatedContext> {
  // Always read cookies() first so Cache Components marks protected Suspense
  // boundaries as request-time dynamic (never statically baking a redirect).
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (!isAuthReady()) {
    redirect(
      `/login?notice=neon-not-configured&next=${encodeURIComponent(currentPath)}`
    );
  }

  const ctx = token ? await getSessionUser() : null;
  if (!ctx) {
    redirect(`/login?next=${encodeURIComponent(currentPath)}`);
  }

  if (!allowedRoles.includes(ctx.role)) {
    redirect(getRoleHomePath(ctx.role));
  }

  return ctx;
}

/**
 * Route Handler guard returning either the authenticated context or a JSON error.
 */
export async function requireApiRole(
  allowedRoles: UserRole[]
): Promise<{ ctx: AuthenticatedContext } | { error: NextResponse }> {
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
