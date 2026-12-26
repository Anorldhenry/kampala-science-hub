import crypto from "node:crypto";

export const PASSWORD_RESET_TTL_MINUTES = 20;
const RESET_TOKEN_REGEX = /^[A-Za-z0-9_-]{32,128}$/;

/**
 * Generates a 256-bit cryptographically random URL-safe reset token and its
 * SHA-256 database digest (raw tokens are never stored in PostgreSQL).
 */
export function generatePasswordResetToken(): {
  rawToken: string;
  tokenHash: string;
} {
  const rawToken = crypto.randomBytes(32).toString("base64url");
  return {
    rawToken,
    tokenHash: hashPasswordResetToken(rawToken),
  };
}

export function hashPasswordResetToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function isValidPasswordResetToken(value: unknown): value is string {
  return typeof value === "string" && RESET_TOKEN_REGEX.test(value.trim());
}

export function buildPasswordResetPath(rawToken: string): string {
  return `/reset-password?token=${encodeURIComponent(rawToken)}`;
}

export function buildPasswordResetUrl(baseOrigin: string, rawToken: string): string {
  const configuredOrigin =
    process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "") ||
    baseOrigin.replace(/\/+$/, "");
  return `${configuredOrigin}${buildPasswordResetPath(rawToken)}`;
}

export function hasEmailDeliveryConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

/**
 * Dispatches a password reset email via Resend when `RESEND_API_KEY` is configured.
 * Returns `{ delivered: false, provider: "none" }` if email delivery isn't configured.
 */
export async function sendPasswordResetEmail(input: {
  toEmail: string;
  fullName: string;
  resetUrl: string;
}): Promise<{ delivered: boolean; provider: "resend" | "none" }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return { delivered: false, provider: "none" };
  }

  const from =
    process.env.RESEND_FROM_EMAIL?.trim() ||
    "Kampala Science Hub <onboarding@resend.dev>";

  const safeName = input.fullName.trim() || "Student";
  const textBody = [
    `Hello ${safeName},`,
    "",
    "We received a request to reset your Kampala Science Hub password.",
    `Open this one-time link within ${PASSWORD_RESET_TTL_MINUTES} minutes to set a new password:`,
    input.resetUrl,
    "",
    "If you did not request this reset, you can safely ignore this message.",
  ].join("\n");

  const htmlBody = `
    <div style="font-family:sans-serif;max-width:520px;margin:0 auto;color:#0F172A">
      <h2 style="margin-bottom:8px;">Reset your Kampala Science Hub password</h2>
      <p>Hello ${safeName.replace(/[<>&"]/g, "")},</p>
      <p>Click the button below within ${PASSWORD_RESET_TTL_MINUTES} minutes to choose a new password:</p>
      <p style="margin:24px 0;">
        <a href="${input.resetUrl}" style="background:#0D9488;color:#ffffff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:700;display:inline-block;">
          Reset Password
        </a>
      </p>
      <p style="font-size:12px;color:#475569;">If the button does not work, copy and paste this link:<br/>${input.resetUrl}</p>
      <p style="font-size:12px;color:#64748B;">If you did not request a password reset, you can safely ignore this email.</p>
    </div>
  `.trim();

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [input.toEmail],
      subject: "Reset your Kampala Science Hub password",
      text: textBody,
      html: htmlBody,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    console.error("Resend password reset email failed:", res.status, errText);
    return { delivered: false, provider: "resend" };
  }

  return { delivered: true, provider: "resend" };
}
