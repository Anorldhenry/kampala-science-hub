import type { UserRole } from "@/types/database";

export const SESSION_COOKIE_NAME = "ksh_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface SessionPayload {
  userId: string;
  v?: number;
  r?: UserRole;
  exp: number;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(value: string): Uint8Array | null {
  try {
    const padded = value.replace(/-/g, "+").replace(/_/g, "/") +
      "=".repeat((4 - (value.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export function getAuthSecret(): string | null {
  const configured = process.env.AUTH_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  if (process.env.NODE_ENV !== "production") {
    const dbUrl = process.env.DATABASE_URL?.trim();
    if (dbUrl) {
      return `dev-session-secret:${dbUrl}`;
    }
  }
  return null;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

export async function signPayload(
  payload: unknown,
  secretOverride?: string
): Promise<string> {
  const secret = secretOverride ?? getAuthSecret();
  if (!secret) {
    throw new Error("AUTH_SECRET is not configured.");
  }

  const encoder = new TextEncoder();
  const payloadBytes = encoder.encode(JSON.stringify(payload));
  const payloadB64 = toBase64Url(payloadBytes);

  const key = await importHmacKey(secret);
  const sigBuffer = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(payloadB64)
  );
  const sigB64 = toBase64Url(new Uint8Array(sigBuffer));

  return `${payloadB64}.${sigB64}`;
}

export async function verifySignedPayload<T>(
  token: string,
  secretOverride?: string
): Promise<T | null> {
  const secret = secretOverride ?? getAuthSecret();
  if (!secret || !token) {
    return null;
  }

  const parts = token.split(".");
  if (parts.length !== 2) {
    return null;
  }

  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) {
    return null;
  }

  const sigBytes = fromBase64Url(sigB64);
  const payloadBytes = fromBase64Url(payloadB64);
  if (!sigBytes || !payloadBytes) {
    return null;
  }

  const key = await importHmacKey(secret);
  const encoder = new TextEncoder();
  const valid = await crypto.subtle.verify(
    "HMAC",
    key,
    sigBytes as BufferSource,
    encoder.encode(payloadB64)
  );

  if (!valid) {
    return null;
  }

  try {
    return JSON.parse(new TextDecoder().decode(payloadBytes)) as T;
  } catch {
    return null;
  }
}

export async function createSessionToken(
  userId: string,
  ttlSeconds = SESSION_TTL_SECONDS,
  secretOverride?: string,
  sessionVersion = 1,
  role?: UserRole
): Promise<string> {
  const payload: SessionPayload = {
    userId,
    v: sessionVersion,
    ...(role ? { r: role } : {}),
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  return signPayload(payload, secretOverride);
}

export async function verifySessionToken(
  token: string,
  secretOverride?: string
): Promise<SessionPayload | null> {
  const payload = await verifySignedPayload<SessionPayload>(
    token,
    secretOverride
  );
  if (
    !payload ||
    typeof payload.userId !== "string" ||
    typeof payload.exp !== "number" ||
    (payload.v !== undefined &&
      (typeof payload.v !== "number" || !Number.isInteger(payload.v) || payload.v < 1)) ||
    (payload.r !== undefined &&
      payload.r !== "student" &&
      payload.r !== "teacher" &&
      payload.r !== "admin")
  ) {
    return null;
  }
  if (payload.exp <= Math.floor(Date.now() / 1000)) {
    return null;
  }
  return payload;
}
