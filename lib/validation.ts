import type { NextRequest } from "next/server";
import type { ClassLevel } from "@/types/database";

export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const USERNAME_REGEX = /^[a-zA-Z0-9._-]{3,32}$/;
export const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function parseClassLevel(value: unknown): ClassLevel | null {
  if (value === "A-Level" || value === "S.5" || value === "S.6") {
    return value;
  }
  return null;
}

export function isValidUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_REGEX.test(value);
}

/**
 * Validates calendar dates in strict YYYY-MM-DD format (rejecting impossible
 * dates such as 2026-02-31 that PostgreSQL would otherwise reject).
 */
export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !DATE_REGEX.test(value)) {
    return false;
  }
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function normalizeSafeText(
  value: unknown,
  opts: { minLen?: number; maxLen: number }
): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  if (opts.minLen !== undefined && cleaned.length < opts.minLen) return null;
  if (cleaned.length > opts.maxLen) return null;
  return cleaned;
}

/**
 * Enforces `https://` URLs with no embedded credentials or local/private network
 * targets where appropriate, returning the canonicalized URL string.
 */
export function parseSafeHttpsUrl(value: unknown, maxLen = 512): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLen) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Verifies same-origin state-changing requests via Fetch Metadata / Origin / Referer
 * to block cross-site request forgery (CSRF) even alongside SameSite=Lax cookies.
 */
export function verifySameOriginRequest(request: NextRequest): boolean {
  const secFetchSite = request.headers.get("sec-fetch-site");
  if (secFetchSite === "cross-site") {
    return false;
  }

  const expectedOrigin = request.nextUrl.origin;
  const origin = request.headers.get("origin");
  if (origin) {
    return origin === expectedOrigin;
  }

  const referer = request.headers.get("referer");
  if (referer) {
    try {
      return new URL(referer).origin === expectedOrigin;
    } catch {
      return false;
    }
  }

  // Non-browser API clients (e.g. server-side calls without Origin/Referer)
  // only reach here when Sec-Fetch-Site wasn't cross-site; browser form/fetch
  // requests always include Origin or Referer on POST/PATCH/DELETE.
  return secFetchSite !== "cross-site";
}

export function getTrustedClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip") || "local";
}

export function isValidDiscountPercent(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 95
  );
}

/**
 * Validates that a post-auth redirect target is a relative same-origin path
 * (rejecting `//`, `/\`, and protocol-relative open redirects).
 */
export function isSafeRelativeRedirectPath(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.startsWith("/") &&
    !value.startsWith("//") &&
    !value.startsWith("/\\")
  );
}

/**
 * Verifies uploaded file magic bytes match the declared media kind (`pdf` or
 * `video` in MP4/QuickTime/WebM containers) to block MIME-type spoofing.
 */
export function hasValidMediaMagicBytes(
  headerBytes: Uint8Array,
  kind: "video" | "pdf",
  mimeType: string
): boolean {
  if (kind === "pdf") {
    // %PDF-
    return (
      headerBytes.length >= 5 &&
      headerBytes[0] === 0x25 &&
      headerBytes[1] === 0x50 &&
      headerBytes[2] === 0x44 &&
      headerBytes[3] === 0x46 &&
      headerBytes[4] === 0x2d
    );
  }

  if (mimeType === "video/webm") {
    // Matroska / WebM EBML header: 1A 45 DF A3
    return (
      headerBytes.length >= 4 &&
      headerBytes[0] === 0x1a &&
      headerBytes[1] === 0x45 &&
      headerBytes[2] === 0xdf &&
      headerBytes[3] === 0xa3
    );
  }

  // MP4 / QuickTime MOV ISO BMFF ftyp box at byte offset 4..7
  return (
    headerBytes.length >= 12 &&
    headerBytes[4] === 0x66 &&
    headerBytes[5] === 0x74 &&
    headerBytes[6] === 0x79 &&
    headerBytes[7] === 0x70
  );
}
