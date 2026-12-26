import { NextResponse, type NextRequest } from "next/server";
import {
  getRoleHomePath,
  getSessionCookieOptions,
  isAuthReady,
} from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { normalizeUgandaPhone } from "@/lib/pricing";
import { checkRateLimit } from "@/lib/rate-limit";
import { createSessionToken, SESSION_COOKIE_NAME } from "@/lib/session-token";
import {
  EMAIL_REGEX,
  getTrustedClientIp,
  isSafeRelativeRedirectPath,
  isValidUuid,
  normalizeSafeText,
  verifySameOriginRequest,
} from "@/lib/validation";
import type { UserRole } from "@/types/database";

function getSafeNextPath(nextPath: unknown, role: UserRole): string {
  if (isSafeRelativeRedirectPath(nextPath)) {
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
  const rateLimit = checkRateLimit(`signup:${ip}`, 15, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many signup attempts. Please wait a moment and try again." },
      {
        status: 429,
        headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
      }
    );
  }

  let body: {
    fullName?: unknown;
    phoneNumber?: unknown;
    email?: unknown;
    password?: unknown;
    intent?: unknown;
    nextPath?: unknown;
    selectedSubjectIds?: unknown;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const fullName = normalizeSafeText(body.fullName, { minLen: 2, maxLen: 100 });
  const rawEmail =
    typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const rawPhone =
    typeof body.phoneNumber === "string" ? body.phoneNumber.trim() : "";
  const isAdminIntent = body.intent === "admin";

  if (!fullName) {
    return NextResponse.json(
      { error: "Enter your full name (2–100 characters)." },
      { status: 400 }
    );
  }

  if (!EMAIL_REGEX.test(rawEmail) || rawEmail.length > 254) {
    return NextResponse.json(
      { error: "Enter a valid email address." },
      { status: 400 }
    );
  }

  if (password.length < 8 || password.length > 128) {
    return NextResponse.json(
      { error: "Password must be between 8 and 128 characters long." },
      { status: 400 }
    );
  }

  let normalizedPhone: string | null = null;
  if (rawPhone) {
    normalizedPhone = normalizeUgandaPhone(rawPhone);
    if (!normalizedPhone) {
      return NextResponse.json(
        {
          error:
            "Enter a valid Ugandan mobile number starting with 07X (or +2567X).",
        },
        { status: 400 }
      );
    }
  }

  let createdUserId: string | null = null;
  let assignedRole: UserRole = isAdminIntent ? "admin" : "student";

  try {
    await ensureSchemaReady();
    const sql = getSql();
    const passwordHash = await hashPassword(password);

    if (isAdminIntent) {
      // Atomic first-admin creation guarded by a transaction-level advisory lock.
      const txResults = await sql.transaction((txn) => [
        txn`SELECT pg_advisory_xact_lock(90210)`,
        txn`
          WITH admin_check AS (
            SELECT count(*)::int AS admin_count
            FROM public.profiles
            WHERE role = 'admin'
          ),
          email_check AS (
            SELECT EXISTS (
              SELECT 1 FROM public.users WHERE lower(email) = lower(${rawEmail})
            ) AS email_taken
          ),
          inserted_user AS (
            INSERT INTO public.users (email, password_hash)
            SELECT lower(${rawEmail}), ${passwordHash}
            FROM admin_check, email_check
            WHERE admin_check.admin_count = 0
              AND email_check.email_taken = false
            RETURNING id, email
          ),
          inserted_profile AS (
            INSERT INTO public.profiles (id, email, full_name, role, phone_number)
            SELECT id, email, ${fullName}, 'admin', ${normalizedPhone}
            FROM inserted_user
            RETURNING id::text AS id, role
          )
          SELECT
            (SELECT admin_count FROM admin_check) AS admin_count,
            (SELECT email_taken FROM email_check) AS email_taken,
            (SELECT id FROM inserted_profile) AS id,
            (SELECT role FROM inserted_profile) AS role
        `,
      ]);

      const outcome = txResults[1]?.[0] as
        | {
            admin_count: number;
            email_taken: boolean;
            id: string | null;
            role: UserRole | null;
          }
        | undefined;

      if (!outcome) {
        return NextResponse.json(
          { error: "Unable to create admin account." },
          { status: 500 }
        );
      }

      if (outcome.admin_count > 0) {
        return NextResponse.json(
          {
            error:
              "An administrator account already exists. Ask the existing admin to assign your admin role from the Admin Console.",
          },
          { status: 403 }
        );
      }

      if (outcome.email_taken) {
        return NextResponse.json(
          { error: "An account with this email already exists." },
          { status: 409 }
        );
      }

      createdUserId = outcome.id;
      assignedRole = "admin";
    } else {
      const txResults = await sql.transaction((txn) => [
        txn`
          WITH email_check AS (
            SELECT EXISTS (
              SELECT 1 FROM public.users WHERE lower(email) = lower(${rawEmail})
            ) AS email_taken
          ),
          inserted_user AS (
            INSERT INTO public.users (email, password_hash)
            SELECT lower(${rawEmail}), ${passwordHash}
            FROM email_check
            WHERE email_check.email_taken = false
            RETURNING id, email
          ),
          inserted_profile AS (
            INSERT INTO public.profiles (id, email, full_name, role, phone_number)
            SELECT id, email, ${fullName}, 'student', ${normalizedPhone}
            FROM inserted_user
            RETURNING id::text AS id
          )
          SELECT
            (SELECT email_taken FROM email_check) AS email_taken,
            (SELECT id FROM inserted_profile) AS id
        `,
      ]);

      const outcome = txResults[0]?.[0] as
        | { email_taken: boolean; id: string | null }
        | undefined;

      if (outcome?.email_taken) {
        return NextResponse.json(
          { error: "An account with this email already exists." },
          { status: 409 }
        );
      }

      createdUserId = outcome?.id ?? null;
      assignedRole = "student";
    }
  } catch (err) {
    const pgCode =
      err && typeof err === "object" && "code" in err
        ? String((err as { code?: unknown }).code)
        : "";
    if (pgCode === "23505") {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }
    console.error("Signup database error:", err);
    return NextResponse.json(
      {
        error:
          "Unable to reach the database right now. Please try signing up again.",
      },
      { status: 503 }
    );
  }

  if (!createdUserId) {
    return NextResponse.json(
      { error: "Account creation failed. Please try again." },
      { status: 500 }
    );
  }

  const rawSelectedIds = Array.isArray(body.selectedSubjectIds)
    ? Array.from(
        new Set(body.selectedSubjectIds.filter((id): id is string => isValidUuid(id)))
      ).slice(0, 4)
    : [];

  const token = await createSessionToken(
    createdUserId,
    undefined,
    undefined,
    1,
    assignedRole
  );
  const defaultStudentTarget =
    assignedRole === "student" && rawSelectedIds.length > 0
      ? `/checkout?subjects=${encodeURIComponent(rawSelectedIds.join(","))}`
      : undefined;
  const redirectTo = getSafeNextPath(
    body.nextPath ?? defaultStudentTarget,
    assignedRole
  );

  const response = NextResponse.json(
    {
      user: {
        id: createdUserId,
        email: rawEmail,
        role: assignedRole,
      },
      redirectTo,
    },
    { status: 201 }
  );

  response.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
  return response;
}
