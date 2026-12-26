import { NextResponse, type NextRequest } from "next/server";
import { isAuthReady } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import {
  buildPasswordResetPath,
  buildPasswordResetUrl,
  generatePasswordResetToken,
  hasEmailDeliveryConfigured,
  PASSWORD_RESET_TTL_MINUTES,
  sendPasswordResetEmail,
} from "@/lib/password-reset";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  EMAIL_REGEX,
  getTrustedClientIp,
  verifySameOriginRequest,
} from "@/lib/validation";

const GENERIC_RESET_MESSAGE =
  "If an account with that email address exists, password reset instructions have been prepared. Check your inbox (and spam folder) — links expire after 20 minutes.";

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
          "Neon DATABASE_URL or AUTH_SECRET is not configured yet. Configure authentication in .env.local.",
      },
      { status: 503 }
    );
  }

  const ip = getTrustedClientIp(request);
  const ipLimit = checkRateLimit(`forgot-pwd-ip:${ip}`, 10, 60_000);
  if (!ipLimit.allowed) {
    return NextResponse.json(
      {
        error:
          "Too many password reset requests from this connection. Please wait a moment.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(ipLimit.retryAfterSeconds) },
      }
    );
  }

  let body: { email?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const email =
    typeof body.email === "string" ? body.email.trim().toLowerCase() : "";

  if (!EMAIL_REGEX.test(email) || email.length > 254) {
    return NextResponse.json(
      { error: "Enter the valid email address linked to your account." },
      { status: 400 }
    );
  }

  // Per-email cooldown silently returns generic 200 to avoid account enumeration.
  const emailLimit = checkRateLimit(`forgot-pwd-email:${email}`, 3, 300_000);
  if (!emailLimit.allowed) {
    return NextResponse.json({ message: GENERIC_RESET_MESSAGE });
  }

  try {
    await ensureSchemaReady();
    const sql = getSql();

    const rows = await sql`
      SELECT
        u.id::text AS id,
        u.email,
        p.full_name,
        p.role
      FROM public.users u
      JOIN public.profiles p ON p.id = u.id
      WHERE lower(u.email) = lower(${email})
      LIMIT 1
    `;

    const record = rows[0] as
      | { id: string; email: string; full_name: string; role: string }
      | undefined;

    if (!record || record.email.endsWith(".local")) {
      return NextResponse.json({ message: GENERIC_RESET_MESSAGE });
    }

    const { rawToken, tokenHash } = generatePasswordResetToken();
    await sql.transaction((txn) => [
      txn`
        DELETE FROM public.password_reset_tokens
        WHERE user_id = ${record.id}::uuid
          AND used_at IS NULL
      `,
      txn`
        INSERT INTO public.password_reset_tokens (
          user_id,
          token_hash,
          expires_at,
          requested_ip
        )
        VALUES (
          ${record.id}::uuid,
          ${tokenHash},
          now() + (${PASSWORD_RESET_TTL_MINUTES} * interval '1 minute'),
          ${ip}
        )
      `,
    ]);

    const resetPath = buildPasswordResetPath(rawToken);
    const resetUrl = buildPasswordResetUrl(request.nextUrl.origin, rawToken);
    const emailConfigured = hasEmailDeliveryConfigured();

    if (emailConfigured) {
      await sendPasswordResetEmail({
        toEmail: record.email,
        fullName: record.full_name,
        resetUrl,
      });
      return NextResponse.json({ message: GENERIC_RESET_MESSAGE });
    }

    // In local development without RESEND_API_KEY, allow testing student reset
    // end-to-end without exposing tokens in production or for staff accounts.
    if (
      process.env.NODE_ENV === "development" &&
      record.role === "student"
    ) {
      console.info(
        `[DEV Password Reset] ${record.email} -> ${resetUrl}`
      );
      return NextResponse.json({
        message: GENERIC_RESET_MESSAGE,
        devResetPath: resetPath,
      });
    }

    console.warn(
      "Password reset requested, but RESEND_API_KEY is not configured for email delivery."
    );
    return NextResponse.json({ message: GENERIC_RESET_MESSAGE });
  } catch (err) {
    console.error("Forgot password error:", err);
    return NextResponse.json(
      { error: "Unable to process password reset request right now." },
      { status: 503 }
    );
  }
}
