import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookieOptions, requireApiRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/password";
import { normalizeUgandaPhone } from "@/lib/pricing";
import { checkRateLimit } from "@/lib/rate-limit";
import { createSessionToken, SESSION_COOKIE_NAME } from "@/lib/session-token";
import { normalizeSafeText } from "@/lib/validation";

export async function GET() {
  const auth = await requireApiRole(["student", "teacher", "admin"]);
  if ("error" in auth) return auth.error;

  const { profile, email, role } = auth.ctx;
  return NextResponse.json({
    profile: {
      id: profile.id,
      email,
      username: profile.username,
      fullName: profile.full_name,
      role,
      phoneNumber: profile.phone_number,
    },
  });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireApiRole(["student", "teacher", "admin"], request);
  if ("error" in auth) return auth.error;

  let body: {
    action?: unknown;
    fullName?: unknown;
    phoneNumber?: unknown;
    currentPassword?: unknown;
    newPassword?: unknown;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const action =
    body.action === "password" || body.action === "profile"
      ? body.action
      : body.currentPassword !== undefined || body.newPassword !== undefined
        ? "password"
        : "profile";

  await ensureSchemaReady();
  const sql = getSql();

  if (action === "profile") {
    const cleanFullName = normalizeSafeText(body.fullName, {
      minLen: 2,
      maxLen: 100,
    });

    if (!cleanFullName) {
      return NextResponse.json(
        { error: "Display name must be between 2 and 100 characters." },
        { status: 400 }
      );
    }

    let nextPhone: string | null = null;
    if (typeof body.phoneNumber === "string" && body.phoneNumber.trim()) {
      nextPhone = normalizeUgandaPhone(body.phoneNumber);
      if (!nextPhone) {
        return NextResponse.json(
          {
            error:
              "Enter a valid Ugandan Mobile Money number starting with 07X (or +2567X), or clear the field.",
          },
          { status: 400 }
        );
      }
    }

    const updatedRows = await sql`
      UPDATE public.profiles
      SET
        full_name = ${cleanFullName},
        phone_number = ${nextPhone}
      WHERE id = ${auth.ctx.userId}::uuid
      RETURNING
        id::text,
        email,
        username,
        full_name,
        role,
        phone_number,
        updated_at::text
    `;

    const updated = updatedRows[0] as
      | {
          id: string;
          email: string;
          username: string | null;
          full_name: string;
          role: string;
          phone_number: string | null;
          updated_at: string;
        }
      | undefined;

    if (!updated) {
      return NextResponse.json(
        { error: "Account profile not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      message: "Profile and default Mobile Money number updated.",
      profile: {
        id: updated.id,
        email: updated.email,
        username: updated.username,
        fullName: updated.full_name,
        role: updated.role,
        phoneNumber: updated.phone_number,
      },
    });
  }

  // Password change flow (verifies current password and rotates session_version)
  const rateLimit = checkRateLimit(
    `change-pwd:${auth.ctx.userId}`,
    8,
    300_000
  );
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many password change attempts. Please wait a few minutes." },
      {
        status: 429,
        headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
      }
    );
  }

  const currentPassword =
    typeof body.currentPassword === "string" ? body.currentPassword : "";
  const newPassword =
    typeof body.newPassword === "string" ? body.newPassword : "";

  if (!currentPassword || currentPassword.length > 128) {
    return NextResponse.json(
      { error: "Enter your current password." },
      { status: 400 }
    );
  }

  if (newPassword.length < 8 || newPassword.length > 128) {
    return NextResponse.json(
      { error: "New password must be between 8 and 128 characters long." },
      { status: 400 }
    );
  }

  if (newPassword === currentPassword) {
    return NextResponse.json(
      { error: "New password must be different from your current password." },
      { status: 400 }
    );
  }

  const userRows = (await sql`
    SELECT password_hash
    FROM public.users
    WHERE id = ${auth.ctx.userId}::uuid
    LIMIT 1
  `) as { password_hash: string }[];

  const userRecord = userRows[0];
  if (
    !userRecord ||
    !(await verifyPassword(currentPassword, userRecord.password_hash))
  ) {
    return NextResponse.json(
      { error: "Your current password is incorrect." },
      { status: 401 }
    );
  }

  const newHash = await hashPassword(newPassword);
  const updatedUsers = (await sql`
    UPDATE public.users
    SET
      password_hash = ${newHash},
      session_version = session_version + 1
    WHERE id = ${auth.ctx.userId}::uuid
    RETURNING session_version
  `) as { session_version: number }[];

  const nextVersion = updatedUsers[0]?.session_version;
  if (!nextVersion) {
    return NextResponse.json(
      { error: "Unable to update password." },
      { status: 500 }
    );
  }

  // Re-issue this browser's session cookie so the active user stays signed in
  // while older sessions on other devices are invalidated.
  const freshToken = await createSessionToken(
    auth.ctx.userId,
    undefined,
    undefined,
    nextVersion,
    auth.ctx.role
  );

  const response = NextResponse.json({
    message:
      "Password changed successfully. Other signed-in sessions have been signed out.",
  });
  response.cookies.set(
    SESSION_COOKIE_NAME,
    freshToken,
    getSessionCookieOptions()
  );
  return response;
}
