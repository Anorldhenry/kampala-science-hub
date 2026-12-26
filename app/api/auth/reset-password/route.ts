import { NextResponse, type NextRequest } from "next/server";
import { isAuthReady } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import {
  hashPasswordResetToken,
  isValidPasswordResetToken,
} from "@/lib/password-reset";
import { checkRateLimit } from "@/lib/rate-limit";
import { getTrustedClientIp, verifySameOriginRequest } from "@/lib/validation";

export async function POST(request: NextRequest) {
  if (!verifySameOriginRequest(request)) {
    return NextResponse.json(
      { error: "Cross-origin request rejected." },
      { status: 403 }
    );
  }

  if (!isAuthReady()) {
    return NextResponse.json(
      { error: "Authentication service is not configured." },
      { status: 503 }
    );
  }

  const ip = getTrustedClientIp(request);
  const rateLimit = checkRateLimit(`reset-pwd-ip:${ip}`, 12, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many reset attempts. Please wait a minute and try again." },
      {
        status: 429,
        headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
      }
    );
  }

  let body: { token?: unknown; newPassword?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const rawToken = typeof body.token === "string" ? body.token.trim() : "";
  const newPassword =
    typeof body.newPassword === "string" ? body.newPassword : "";

  if (!isValidPasswordResetToken(rawToken)) {
    return NextResponse.json(
      { error: "This password reset link is invalid or incomplete." },
      { status: 400 }
    );
  }

  if (newPassword.length < 8 || newPassword.length > 128) {
    return NextResponse.json(
      { error: "New password must be between 8 and 128 characters long." },
      { status: 400 }
    );
  }

  try {
    await ensureSchemaReady();
    const sql = getSql();
    const tokenHash = hashPasswordResetToken(rawToken);
    const passwordHash = await hashPassword(newPassword);

    // Atomically consume a valid unused token, set the new password hash, and
    // increment session_version to revoke any pre-existing sessions.
    const txResults = await sql.transaction((txn) => [
      txn`
        WITH claimed AS (
          UPDATE public.password_reset_tokens
          SET used_at = now()
          WHERE token_hash = ${tokenHash}
            AND used_at IS NULL
            AND expires_at > now()
          RETURNING user_id
        ),
        updated_user AS (
          UPDATE public.users u
          SET
            password_hash = ${passwordHash},
            session_version = u.session_version + 1
          FROM claimed c
          WHERE u.id = c.user_id
          RETURNING u.id::text AS user_id
        ),
        cleaned_tokens AS (
          DELETE FROM public.password_reset_tokens
          WHERE user_id IN (SELECT user_id::uuid FROM updated_user)
            AND used_at IS NULL
        )
        SELECT user_id FROM updated_user
      `,
    ]);

    const outcome = txResults[0]?.[0] as { user_id: string } | undefined;
    if (!outcome?.user_id) {
      return NextResponse.json(
        {
          error:
            "This password reset link has expired or has already been used. Request a fresh reset link.",
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      message: "Password updated successfully. Sign in with your new password.",
    });
  } catch (err) {
    console.error("Reset password error:", err);
    return NextResponse.json(
      { error: "Unable to reset password right now. Please try again." },
      { status: 503 }
    );
  }
}
