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
import type { UserRole } from "@/types/database";

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return request.headers.get("x-real-ip") || "local";
}

function getSafeRedirect(nextPath: unknown, role: UserRole): string {
  if (
    typeof nextPath === "string" &&
    nextPath.startsWith("/") &&
    !nextPath.startsWith("//")
  ) {
    if (nextPath.startsWith("/admin") && role !== "admin") {
      return getRoleHomePath(role);
    }
    if (
      nextPath.startsWith("/teacher") &&
      role !== "teacher" &&
      role !== "admin"
    ) {
      return getRoleHomePath(role);
    }
    return nextPath;
  }
  return getRoleHomePath(role);
}

export async function POST(request: NextRequest) {
  if (!isAuthReady()) {
    return NextResponse.json(
      {
        error:
          "Neon DATABASE_URL or AUTH_SECRET is not configured yet. Add DATABASE_URL to .env.local.",
      },
      { status: 503 }
    );
  }

  const ip = getClientIp(request);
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
    email?: unknown;
    password?: unknown;
    nextPath?: unknown;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const email =
    typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!email || !password) {
    return NextResponse.json(
      { error: "Email and password are required." },
      { status: 400 }
    );
  }

  await ensureSchemaReady();
  const sql = getSql();

  const rows = await sql`
    SELECT
      u.id::text AS id,
      u.email,
      u.password_hash,
      p.role
    FROM public.users u
    JOIN public.profiles p ON p.id = u.id
    WHERE lower(u.email) = lower(${email})
    LIMIT 1
  `;

  const record = rows[0] as
    | { id: string; email: string; password_hash: string; role: string }
    | undefined;

  if (!record || !(await verifyPassword(password, record.password_hash))) {
    return NextResponse.json(
      { error: "Invalid email or password." },
      { status: 401 }
    );
  }

  const role: UserRole =
    record.role === "admin" || record.role === "teacher" || record.role === "student"
      ? record.role
      : "student";

  const token = await createSessionToken(record.id);
  const redirectTo = getSafeRedirect(body.nextPath, role);

  const response = NextResponse.json({
    user: {
      id: record.id,
      email: record.email,
      role,
    },
    redirectTo,
  });

  response.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
  return response;
}
