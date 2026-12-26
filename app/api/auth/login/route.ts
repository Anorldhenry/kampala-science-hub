import { NextResponse, type NextRequest } from "next/server";
import {
  getRoleHomePath,
  getSessionCookieOptions,
  isAuthReady,
} from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import { checkRateLimit } from "@/lib/rate-limit";
import { createSessionToken, SESSION_COOKIE_NAME } from "@/lib/session-token";
import {
  getTrustedClientIp,
  isSafeRelativeRedirectPath,
  verifySameOriginRequest,
} from "@/lib/validation";
import type { UserRole } from "@/types/database";

function getSafeRedirect(nextPath: unknown, role: UserRole): string {
  if (isSafeRelativeRedirectPath(nextPath)) {
    if (nextPath.startsWith("/admin") || nextPath.startsWith("/teacher")) {
      return getRoleHomePath(role);
    }
    return nextPath;
  }
  return getRoleHomePath(role);
}

export async function POST(request: NextRequest) {
  if (!verifySameOriginRequest(request)) {
    return NextResponse.json(
      { error: "Cross-origin request rejected." },
      { status: 403 }
    );
  }

  if (!isAuthReady()) {
    return NextResponse.json(
      {
        error:
          "Neon DATABASE_URL or AUTH_SECRET is not configured yet. Add DATABASE_URL to .env.local.",
      },
      { status: 503 }
    );
  }

  const ip = getTrustedClientIp(request);
  const rateLimit = checkRateLimit(`login:${ip}`, 20, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many sign-in attempts. Please wait a moment and try again." },
      {
        status: 429,
        headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
      }
    );
  }

  let body: {
    identifier?: unknown;
    email?: unknown;
    password?: unknown;
    nextPath?: unknown;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const rawIdentifier =
    typeof body.identifier === "string"
      ? body.identifier
      : typeof body.email === "string"
        ? body.email
        : "";
  const loginId = rawIdentifier.trim().toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";

  if (!loginId || !password || loginId.length > 254 || password.length > 128) {
    return NextResponse.json(
      { error: "Valid email/username and password are required." },
      { status: 400 }
    );
  }

  let record:
    | {
        id: string;
        email: string;
        username: string | null;
        password_hash: string;
        session_version: number;
        role: string;
      }
    | undefined;

  try {
    await ensureSchemaReady();
    const sql = getSql();

    const rows = await sql`
      SELECT
        u.id::text AS id,
        u.email,
        u.username,
        u.password_hash,
        u.session_version,
        p.role
      FROM public.users u
      JOIN public.profiles p ON p.id = u.id
      WHERE lower(u.email) = lower(${loginId})
         OR (u.username IS NOT NULL AND lower(u.username) = lower(${loginId}))
      LIMIT 1
    `;

    record = rows[0] as typeof record;
  } catch (err) {
    console.error("Login database error:", err);
    return NextResponse.json(
      {
        error:
          "Unable to reach the database right now. Please try signing in again.",
      },
      { status: 503 }
    );
  }

  if (!record || !(await verifyPassword(password, record.password_hash))) {
    return NextResponse.json(
      { error: "Invalid credentials. Check your username/email and password." },
      { status: 401 }
    );
  }

  const role: UserRole =
    record.role === "admin" || record.role === "teacher" || record.role === "student"
      ? record.role
      : "student";

  const token = await createSessionToken(
    record.id,
    undefined,
    undefined,
    record.session_version ?? 1,
    role
  );
  const redirectTo = getSafeRedirect(body.nextPath, role);

  const response = NextResponse.json({
    user: {
      id: record.id,
      email: record.email,
      username: record.username,
      role,
    },
    redirectTo,
  });

  response.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
  return response;
}
