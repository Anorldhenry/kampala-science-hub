import { NextResponse, type NextRequest } from "next/server";
import { getAuditActorName, recordAdminAuditLog } from "@/lib/audit";
import { requireApiRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { normalizeUgandaPhone } from "@/lib/pricing";
import {
  EMAIL_REGEX,
  isValidUuid,
  normalizeSafeText,
  USERNAME_REGEX,
} from "@/lib/validation";

/**
 * Allows an authenticated admin to provision a new admin or teacher account.
 */
export async function POST(request: NextRequest) {
  const auth = await requireApiRole(["admin"], request);
  if ("error" in auth) return auth.error;

  let body: {
    role?: unknown;
    fullName?: unknown;
    username?: unknown;
    email?: unknown;
    phoneNumber?: unknown;
    password?: unknown;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const targetRole =
    body.role === "admin" || body.role === "teacher" ? body.role : null;
  if (!targetRole) {
    return NextResponse.json(
      { error: "Role must be 'admin' or 'teacher'." },
      { status: 400 }
    );
  }

  const fullName = normalizeSafeText(body.fullName, { minLen: 2, maxLen: 100 });
  if (!fullName) {
    return NextResponse.json(
      { error: "Full name must be between 2 and 100 characters." },
      { status: 400 }
    );
  }

  const password = typeof body.password === "string" ? body.password : "";
  if (password.length < 8 || password.length > 128) {
    return NextResponse.json(
      { error: "Password must be between 8 and 128 characters long." },
      { status: 400 }
    );
  }

  const rawUsername =
    typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
  const rawEmail =
    typeof body.email === "string" ? body.email.trim().toLowerCase() : "";

  if (targetRole === "teacher") {
    if (!USERNAME_REGEX.test(rawUsername)) {
      return NextResponse.json(
        {
          error:
            "Teacher username must be 3–32 characters using letters, numbers, '.', '_', or '-'.",
        },
        { status: 400 }
      );
    }
    if (rawEmail && !EMAIL_REGEX.test(rawEmail)) {
      return NextResponse.json(
        { error: "Enter a valid email address or leave email blank." },
        { status: 400 }
      );
    }
  } else {
    if (!EMAIL_REGEX.test(rawEmail)) {
      return NextResponse.json(
        { error: "A valid email address is required for an admin account." },
        { status: 400 }
      );
    }
    if (rawUsername && !USERNAME_REGEX.test(rawUsername)) {
      return NextResponse.json(
        {
          error:
            "Username must be 3–32 characters using letters, numbers, '.', '_', or '-'.",
        },
        { status: 400 }
      );
    }
  }

  let normalizedPhone: string | null = null;
  const rawPhone =
    typeof body.phoneNumber === "string" ? body.phoneNumber.trim() : "";
  if (rawPhone) {
    normalizedPhone = normalizeUgandaPhone(rawPhone);
    if (!normalizedPhone) {
      return NextResponse.json(
        { error: "Enter a valid Ugandan phone number (07X... or +2567X...)." },
        { status: 400 }
      );
    }
  }

  const finalEmail =
    rawEmail || `${rawUsername}@teacher.kampalascience.local`;
  const finalUsername = rawUsername || null;

  await ensureSchemaReady();
  const sql = getSql();
  const passwordHash = await hashPassword(password);

  const txResults = await sql.transaction((txn) => [
    txn`SELECT pg_advisory_xact_lock(90211)`,
    txn`
      WITH email_check AS (
        SELECT EXISTS (
          SELECT 1 FROM public.users WHERE lower(email) = lower(${finalEmail})
        ) AS email_taken
      ),
      username_check AS (
        SELECT CASE
          WHEN ${finalUsername}::text IS NULL THEN false
          ELSE EXISTS (
            SELECT 1
            FROM public.users
            WHERE username IS NOT NULL
              AND lower(username) = lower(${finalUsername})
          )
        END AS username_taken
      ),
      inserted_user AS (
        INSERT INTO public.users (email, username, password_hash)
        SELECT lower(${finalEmail}), ${finalUsername}, ${passwordHash}
        FROM email_check, username_check
        WHERE email_check.email_taken = false
          AND username_check.username_taken = false
        RETURNING id, email, username
      ),
      inserted_profile AS (
        INSERT INTO public.profiles (id, email, username, full_name, role, phone_number)
        SELECT id, email, username, ${fullName}, ${targetRole}, ${normalizedPhone}
        FROM inserted_user
        RETURNING
          id::text,
          email,
          username,
          full_name,
          role,
          phone_number,
          created_at::text,
          updated_at::text
      )
      SELECT
        (SELECT email_taken FROM email_check) AS email_taken,
        (SELECT username_taken FROM username_check) AS username_taken,
        (SELECT row_to_json(inserted_profile) FROM inserted_profile) AS profile
    `,
  ]);

  const outcome = txResults[1]?.[0] as
    | {
        email_taken: boolean;
        username_taken: boolean;
        profile: Record<string, unknown> | null;
      }
    | undefined;

  if (!outcome) {
    return NextResponse.json(
      { error: "Unable to create account." },
      { status: 500 }
    );
  }

  if (outcome.email_taken) {
    return NextResponse.json(
      { error: "An account with that email already exists." },
      { status: 409 }
    );
  }

  if (outcome.username_taken) {
    return NextResponse.json(
      { error: "That username is already in use." },
      { status: 409 }
    );
  }

  if (!outcome.profile) {
    return NextResponse.json(
      { error: "Account creation failed." },
      { status: 500 }
    );
  }

  await recordAdminAuditLog(sql, {
    actorId: auth.ctx.userId,
    actorName: getAuditActorName(auth.ctx),
    action: "user.staff_created",
    targetType: "user",
    targetId: String(outcome.profile.id ?? ""),
    summary: `Created ${targetRole} account for ${fullName} (${
      finalUsername ? `@${finalUsername}` : finalEmail
    })`,
    metadata: {
      role: targetRole,
      username: finalUsername,
      email: finalEmail,
    },
  });

  return NextResponse.json({ profile: outcome.profile }, { status: 201 });
}

/**
 * Allows an authenticated admin to update/reset username, fullName, or password
 * for an existing staff account (such as the Teacher Studio credentials).
 */
export async function PATCH(request: NextRequest) {
  const auth = await requireApiRole(["admin"], request);
  if ("error" in auth) return auth.error;

  let body: {
    profileId?: unknown;
    fullName?: unknown;
    username?: unknown;
    password?: unknown;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!isValidUuid(body.profileId)) {
    return NextResponse.json(
      { error: "Valid profileId is required." },
      { status: 400 }
    );
  }

  const nextFullName = normalizeSafeText(body.fullName, {
    minLen: 2,
    maxLen: 100,
  });

  let nextUsername: string | null = null;
  if (typeof body.username === "string" && body.username.trim()) {
    const trimmed = body.username.trim().toLowerCase();
    if (!USERNAME_REGEX.test(trimmed)) {
      return NextResponse.json(
        {
          error:
            "Username must be 3–32 characters using letters, numbers, '.', '_', or '-'.",
        },
        { status: 400 }
      );
    }
    nextUsername = trimmed;
  }

  let nextPasswordHash: string | null = null;
  if (typeof body.password === "string" && body.password.length > 0) {
    if (body.password.length < 8 || body.password.length > 128) {
      return NextResponse.json(
        { error: "New password must be between 8 and 128 characters long." },
        { status: 400 }
      );
    }
    nextPasswordHash = await hashPassword(body.password);
  }

  if (!nextFullName && !nextUsername && !nextPasswordHash) {
    return NextResponse.json(
      { error: "Provide at least a new username, full name, or password." },
      { status: 400 }
    );
  }

  await ensureSchemaReady();
  const sql = getSql();

  const targetRows = (await sql`
    SELECT role FROM public.profiles WHERE id = ${body.profileId}::uuid LIMIT 1
  `) as { role: string }[];

  if (!targetRows[0]) {
    return NextResponse.json(
      { error: "User account not found." },
      { status: 404 }
    );
  }

  if (targetRows[0].role !== "teacher") {
    return NextResponse.json(
      { error: "Credential updates here are restricted to Teacher Studio accounts." },
      { status: 403 }
    );
  }

  if (nextUsername) {
    const conflict = await sql`
      SELECT 1
      FROM public.users
      WHERE username IS NOT NULL
        AND lower(username) = lower(${nextUsername})
        AND id <> ${body.profileId}::uuid
      LIMIT 1
    `;
    if (conflict.length > 0) {
      return NextResponse.json(
        { error: "That username is already assigned to another account." },
        { status: 409 }
      );
    }
  }

  const txResults = await sql.transaction((txn) => [
    txn`
      UPDATE public.users u
      SET
        username = COALESCE(${nextUsername}, u.username),
        password_hash = COALESCE(${nextPasswordHash}, u.password_hash),
        session_version = CASE
          WHEN ${nextPasswordHash} IS NOT NULL THEN u.session_version + 1
          ELSE u.session_version
        END
      FROM public.profiles p
      WHERE u.id = ${body.profileId}::uuid
        AND p.id = u.id
        AND p.role = 'teacher'
      RETURNING u.id::text
    `,
    txn`
      UPDATE public.profiles
      SET
        username = COALESCE(${nextUsername}, username),
        full_name = COALESCE(${nextFullName}, full_name)
      WHERE id = ${body.profileId}::uuid
        AND role = 'teacher'
      RETURNING
        id::text,
        email,
        username,
        full_name,
        role,
        phone_number,
        created_at::text,
        updated_at::text
    `,
  ]);

  const updatedProfile = txResults[1]?.[0] as
    | { id: string; full_name: string; username: string | null }
    | undefined;
  if (!updatedProfile) {
    return NextResponse.json(
      { error: "User account not found." },
      { status: 404 }
    );
  }

  await recordAdminAuditLog(sql, {
    actorId: auth.ctx.userId,
    actorName: getAuditActorName(auth.ctx),
    action: "user.teacher_credentials_updated",
    targetType: "user",
    targetId: updatedProfile.id,
    summary: `Updated teacher credentials for ${updatedProfile.full_name} (${
      updatedProfile.username ? `@${updatedProfile.username}` : updatedProfile.id
    })${nextPasswordHash ? " — password reset" : ""}`,
    metadata: {
      updatedName: Boolean(nextFullName),
      updatedUsername: Boolean(nextUsername),
      passwordReset: Boolean(nextPasswordHash),
    },
  });

  return NextResponse.json({ profile: updatedProfile });
}
