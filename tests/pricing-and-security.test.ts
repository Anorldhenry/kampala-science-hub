import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  calculateUgxBundlePrice,
  detectUgandaNetwork,
  formatUgx,
  normalizeUgandaPhone,
} from "../lib/pricing.ts";
import { verifyFlutterwaveWebhookSignature } from "../lib/flutterwave.ts";
import { hashPassword, verifyPassword } from "../lib/password.ts";
import { checkRateLimit } from "../lib/rate-limit.ts";
import {
  createSessionToken,
  verifySessionToken,
} from "../lib/session-token.ts";
import { splitSqlStatements } from "../lib/sql-split.ts";

test("UGX bundle discount tiers compute exact totals for 1-4 subjects", () => {
  const base = 35_000;

  const one = calculateUgxBundlePrice(base, 1);
  assert.equal(one.discountPercent, 0);
  assert.equal(one.discountAmountUgx, 0);
  assert.equal(one.totalUgx, 35_000);

  const two = calculateUgxBundlePrice(base, 2);
  assert.equal(two.discountPercent, 10);
  assert.equal(two.discountAmountUgx, 7_000);
  assert.equal(two.totalUgx, 63_000);

  const three = calculateUgxBundlePrice(base, 3);
  assert.equal(three.discountPercent, 15);
  assert.equal(three.discountAmountUgx, 15_750);
  assert.equal(three.totalUgx, 89_250);

  const four = calculateUgxBundlePrice(base, 4);
  assert.equal(four.discountPercent, 25);
  assert.equal(four.discountAmountUgx, 35_000);
  assert.equal(four.totalUgx, 105_000);

  const zero = calculateUgxBundlePrice(base, 0);
  assert.equal(zero.totalUgx, 0);

  assert.equal(formatUgx(105_000), "UGX 105,000");
});

test("UGX bundle calculator rejects invalid subject counts", () => {
  assert.throws(() => calculateUgxBundlePrice(35_000, 5));
  assert.throws(() => calculateUgxBundlePrice(35_000, -1));
  assert.throws(() => calculateUgxBundlePrice(35_000, 2.5));
});

test("Ugandan phone normalization and MTN/Airtel prefix detection", () => {
  assert.equal(normalizeUgandaPhone("0772 123 456"), "0772123456");
  assert.equal(normalizeUgandaPhone("+256 782 111 222"), "0782111222");
  assert.equal(normalizeUgandaPhone("256701999888"), "0701999888");
  assert.equal(normalizeUgandaPhone("0772123"), null);

  for (const prefix of ["077", "078", "076"]) {
    assert.equal(detectUgandaNetwork(`${prefix}1234567`), "MTN");
  }
  for (const prefix of ["070", "075", "074"]) {
    assert.equal(detectUgandaNetwork(`${prefix}1234567`), "AIRTEL");
  }
  assert.equal(detectUgandaNetwork("+256752123456"), "AIRTEL");
  assert.equal(detectUgandaNetwork("0712123456"), null);
});

test("Flutterwave webhook signature verification enforces exact hash", () => {
  const prev = process.env.FLW_WEBHOOK_HASH;
  try {
    process.env.FLW_WEBHOOK_HASH = "ug-science-webhook-secret-2026";
    assert.equal(
      verifyFlutterwaveWebhookSignature("ug-science-webhook-secret-2026"),
      true
    );
    assert.equal(verifyFlutterwaveWebhookSignature("wrong-hash"), false);
    assert.equal(verifyFlutterwaveWebhookSignature(null), false);

    delete process.env.FLW_WEBHOOK_HASH;
    assert.equal(
      verifyFlutterwaveWebhookSignature("ug-science-webhook-secret-2026"),
      false
    );
  } finally {
    if (prev === undefined) {
      delete process.env.FLW_WEBHOOK_HASH;
    } else {
      process.env.FLW_WEBHOOK_HASH = prev;
    }
  }
});

test("Rate limiter allows within quota and blocks excess requests", () => {
  const key = `test-bucket-${Date.now()}`;
  assert.equal(checkRateLimit(key, 2, 60_000).allowed, true);
  assert.equal(checkRateLimit(key, 2, 60_000).allowed, true);
  const blocked = checkRateLimit(key, 2, 60_000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 1);
});

test("Password hashing and verification use salted scrypt safely", async () => {
  const hash = await hashPassword("KampalaScience2026!");
  assert.ok(hash.startsWith("scrypt$"));
  assert.equal(await verifyPassword("KampalaScience2026!", hash), true);
  assert.equal(await verifyPassword("WrongPassword123", hash), false);
});

test("Signed session tokens verify valid payloads and reject tampering/expiry", async () => {
  const secret = "test-secret-with-at-least-32-characters-long";
  const token = await createSessionToken("user-123", 300, secret);
  const verified = await verifySessionToken(token, secret);
  assert.equal(verified?.userId, "user-123");

  const tampered = `${token.slice(0, -2)}xx`;
  assert.equal(await verifySessionToken(tampered, secret), null);

  const expired = await createSessionToken("user-123", -10, secret);
  assert.equal(await verifySessionToken(expired, secret), null);
});

test("SQL splitter preserves dollar-quoted PL/pgSQL blocks in db/schema.sql", () => {
  const schemaPath = path.join(process.cwd(), "db", "schema.sql");
  const sqlText = fs.readFileSync(schemaPath, "utf8");
  const statements = splitSqlStatements(sqlText);
  assert.ok(statements.length >= 15);
  assert.ok(
    statements.some((s) => s.includes("public.set_updated_at()") && s.includes("$$"))
  );
  assert.ok(statements.some((s) => s.includes("insert into public.subjects")));
});

test("Security audit: server secrets and Supabase artifacts never leak into client or app files", () => {
  const root = process.cwd();
  const dirsToScan = ["app", "components", "lib"];
  const forbiddenClientTokens = [
    "DATABASE_URL",
    "AUTH_SECRET",
    "BLOB_READ_WRITE_TOKEN",
    "FLW_SECRET_KEY",
    "FLW_WEBHOOK_HASH",
    "@/lib/db",
    "@/lib/password",
    "@/lib/flutterwave",
  ];
  const forbiddenPublicPrefix =
    /NEXT_PUBLIC_(DATABASE_URL|AUTH_SECRET|BLOB_|FLW_|SUPABASE_)/;

  function walk(dir: string): string[] {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const files: string[] = [];
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        files.push(...walk(fullPath));
      } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
        files.push(fullPath);
      }
    }
    return files;
  }

  for (const relDir of dirsToScan) {
    const absDir = path.join(root, relDir);
    if (!fs.existsSync(absDir)) continue;
    for (const filePath of walk(absDir)) {
      const content = fs.readFileSync(filePath, "utf8");
      assert.equal(
        forbiddenPublicPrefix.test(content),
        false,
        `Forbidden NEXT_PUBLIC_ secret found in ${filePath}`
      );
      assert.equal(
        content.includes("@supabase/"),
        false,
        `Leftover @supabase import found in ${filePath}`
      );
      if (
        content.startsWith('"use client"') ||
        content.startsWith("'use client'")
      ) {
        for (const token of forbiddenClientTokens) {
          assert.equal(
            content.includes(token),
            false,
            `Forbidden server token "${token}" in client module ${filePath}`
          );
        }
      }
    }
  }
});
