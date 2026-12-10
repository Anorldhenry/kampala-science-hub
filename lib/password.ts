import crypto from "node:crypto";

const SCRYPT_KEYLEN = 64;

/**
 * Hashes a plain-text password using a random 16-byte salt and Node's scrypt.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString("hex");
  const derivedKey = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });

  return `scrypt$${salt}$${derivedKey.toString("hex")}`;
}

/**
 * Verifies a plain-text password against a stored `scrypt$<salt>$<hash>` digest.
 */
export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }

  const [, salt, hashHex] = parts;
  if (!salt || !hashHex) {
    return false;
  }

  let expectedKey: Buffer;
  try {
    expectedKey = Buffer.from(hashHex, "hex");
  } catch {
    return false;
  }

  if (expectedKey.length === 0) {
    return false;
  }

  const derivedKey = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, expectedKey.length, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });

  if (derivedKey.length !== expectedKey.length) {
    return false;
  }

  return crypto.timingSafeEqual(derivedKey, expectedKey);
}
