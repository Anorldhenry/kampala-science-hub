import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  calculateUgxBundlePrice,
  detectUgandaNetwork,
  formatUgx,
  getHolidayDiscountConfig,
  normalizeUgandaPhone,
} from "../lib/pricing.ts";
import { verifyFlutterwaveWebhookSignature } from "../lib/flutterwave.ts";
import { evaluateFlutterwaveVerification } from "../lib/payment-settlement.ts";
import { hashPassword, verifyPassword } from "../lib/password.ts";
import { checkRateLimit } from "../lib/rate-limit.ts";
import {
  createSessionToken,
  verifySessionToken,
} from "../lib/session-token.ts";
import { findOverlappingLiveSession } from "../lib/schedule.ts";
import { splitSqlStatements } from "../lib/sql-split.ts";
import {
  hasValidMediaMagicBytes,
  isSafeRelativeRedirectPath,
  isValidDiscountPercent,
  isValidIsoDate,
  parseSafeHttpsUrl,
} from "../lib/validation.ts";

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
    "RESEND_API_KEY",
    "@/lib/db",
    "@/lib/password",
    "@/lib/password-reset",
    "@/lib/audit",
    "@/lib/flutterwave",
    "@/lib/payment-settlement",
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

test("Live session overlap check blocks overlapping slots and permits back-to-back sessions", () => {
  const existing = [
    {
      id: "sess-1",
      title: "Organic Chemistry Drill",
      scheduled_at: "2027-01-10T10:00:00.000Z",
      duration_minutes: 60,
    },
  ];

  // Overlapping inside existing [10:00, 11:00)
  const overlap1 = findOverlappingLiveSession(
    existing,
    Date.parse("2027-01-10T10:30:00.000Z"),
    60
  );
  assert.equal(overlap1?.id, "sess-1");

  // Overlapping from earlier [09:30, 10:15)
  const overlap2 = findOverlappingLiveSession(
    existing,
    Date.parse("2027-01-10T09:30:00.000Z"),
    45
  );
  assert.equal(overlap2?.id, "sess-1");

  // Exact back-to-back [11:00, 12:00) is allowed
  const backToBackAfter = findOverlappingLiveSession(
    existing,
    Date.parse("2027-01-10T11:00:00.000Z"),
    60
  );
  assert.equal(backToBackAfter, null);

  // Exact back-to-back ending at 10:00 [09:00, 10:00) is allowed
  const backToBackBefore = findOverlappingLiveSession(
    existing,
    Date.parse("2027-01-10T09:00:00.000Z"),
    60
  );
  assert.equal(backToBackBefore, null);
});

test("Admin-configured discount rates apply to 2-4 subjects while 1 subject has no discount", () => {
  const customConfig = getHolidayDiscountConfig({
    discount_2_percent: 20,
    discount_3_percent: 30,
    discount_4_percent: 40,
  });

  const single = calculateUgxBundlePrice(35_000, 1, customConfig);
  assert.equal(single.discountPercent, 0);
  assert.equal(single.discountAmountUgx, 0);
  assert.equal(single.totalUgx, 35_000);

  const two = calculateUgxBundlePrice(35_000, 2, customConfig);
  assert.equal(two.discountPercent, 20);
  assert.equal(two.totalUgx, 56_000);

  const three = calculateUgxBundlePrice(35_000, 3, customConfig);
  assert.equal(three.discountPercent, 30);
  assert.equal(three.totalUgx, 73_500);

  const four = calculateUgxBundlePrice(35_000, 4, customConfig);
  assert.equal(four.discountPercent, 40);
  assert.equal(four.totalUgx, 84_000);
});

test("Input validation guards reject invalid dates, discount percentages, and unsafe URLs", () => {
  assert.equal(isValidIsoDate("2026-12-17"), true);
  assert.equal(isValidIsoDate("2026-02-31"), false);
  assert.equal(isValidIsoDate("2026-13-01"), false);

  assert.equal(isValidDiscountPercent(0), true);
  assert.equal(isValidDiscountPercent(25), true);
  assert.equal(isValidDiscountPercent(95), true);
  assert.equal(isValidDiscountPercent(96), false);
  assert.equal(isValidDiscountPercent(-1), false);
  assert.equal(isValidDiscountPercent(12.5), false);

  assert.equal(
    parseSafeHttpsUrl("https://meet.google.com/abc-defg-hij"),
    "https://meet.google.com/abc-defg-hij"
  );
  assert.equal(parseSafeHttpsUrl("javascript:alert(1)"), null);
  assert.equal(parseSafeHttpsUrl("http://insecure.example.com"), null);
  assert.equal(parseSafeHttpsUrl("https://user:pass@example.com"), null);
});

test("Session tokens track session version claims for password/role invalidation", async () => {
  const secret = "test-secret-with-at-least-32-characters-long";
  const token = await createSessionToken("user-123", 300, secret, 3, "teacher");
  const verified = await verifySessionToken(token, secret);
  assert.equal(verified?.userId, "user-123");
  assert.equal(verified?.v, 3);
  assert.equal(verified?.r, "teacher");
});

test("Relative redirect and media magic-byte checks block open redirects and MIME spoofing", () => {
  assert.equal(isSafeRelativeRedirectPath("/dashboard"), true);
  assert.equal(isSafeRelativeRedirectPath("/checkout?subjects=123"), true);
  assert.equal(isSafeRelativeRedirectPath("//evil.example"), false);
  assert.equal(isSafeRelativeRedirectPath("/\\evil.example"), false);
  assert.equal(isSafeRelativeRedirectPath("https://evil.example"), false);

  const pdfBytes = new TextEncoder().encode("%PDF-1.7\n");
  const htmlSpoof = new TextEncoder().encode("<html><script>alert(1)</script>");
  assert.equal(hasValidMediaMagicBytes(pdfBytes, "pdf", "application/pdf"), true);
  assert.equal(hasValidMediaMagicBytes(htmlSpoof, "pdf", "application/pdf"), false);

  const mp4Bytes = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32]);
  const webmBytes = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81]);
  assert.equal(hasValidMediaMagicBytes(mp4Bytes, "video", "video/mp4"), true);
  assert.equal(hasValidMediaMagicBytes(webmBytes, "video", "video/webm"), true);
  assert.equal(hasValidMediaMagicBytes(htmlSpoof, "video", "video/mp4"), false);
});

test("Flutterwave verification evaluator enforces currency, tx_ref, and minimum UGX amount", () => {
  const expected = { tx_ref: "KSH-123-abc", amount_ugx: 63_000 };

  assert.equal(
    evaluateFlutterwaveVerification(
      {
        status: "success",
        message: "ok",
        data: {
          id: 99,
          tx_ref: "KSH-123-abc",
          amount: 63_000,
          currency: "UGX",
          status: "successful",
        },
      },
      expected
    ),
    "successful"
  );

  // Underpayment or wrong currency must NOT unlock subscriptions
  assert.equal(
    evaluateFlutterwaveVerification(
      {
        status: "success",
        message: "ok",
        data: {
          id: 99,
          tx_ref: "KSH-123-abc",
          amount: 50_000,
          currency: "UGX",
          status: "successful",
        },
      },
      expected
    ),
    "pending"
  );

  assert.equal(
    evaluateFlutterwaveVerification(
      {
        status: "success",
        message: "ok",
        data: {
          id: 99,
          tx_ref: "KSH-123-abc",
          amount: 63_000,
          currency: "USD",
          status: "successful",
        },
      },
      expected
    ),
    "pending"
  );

  assert.equal(
    evaluateFlutterwaveVerification(
      {
        status: "success",
        message: "ok",
        data: {
          id: 99,
          tx_ref: "KSH-123-abc",
          amount: 63_000,
          currency: "UGX",
          status: "failed",
        },
      },
      expected
    ),
    "failed"
  );

  assert.equal(
    evaluateFlutterwaveVerification(
      {
        status: "success",
        message: "ok",
        data: {
          id: 99,
          tx_ref: "KSH-123-abc",
          amount: 63_000,
          currency: "UGX",
          status: "pending",
        },
      },
      expected
    ),
    "pending"
  );
});

test("parseClassLevel focuses on A-Level levels and rejects missing, invalid, or non-A-Level strings", async () => {
  const { parseClassLevel } = await import("../lib/validation.ts");

  assert.equal(parseClassLevel("A-Level"), "A-Level");
  assert.equal(parseClassLevel("S.5"), "S.5");
  assert.equal(parseClassLevel("S.6"), "S.6");

  assert.equal(parseClassLevel("  S.5 "), null);
  assert.equal(parseClassLevel(undefined), null);
  assert.equal(parseClassLevel(null), null);
  assert.equal(parseClassLevel(""), null);
  assert.equal(parseClassLevel("O-Level"), null);
  assert.equal(parseClassLevel("S.1"), null);
  assert.equal(parseClassLevel("S.2"), null);
  assert.equal(parseClassLevel("S.4"), null);
  assert.equal(parseClassLevel("P.7"), null);
});

test("gradeLessonQuiz scores student MCQ submissions accurately and guards invalid inputs", async () => {
  const { gradeLessonQuiz } = await import("../lib/quiz.ts");

  const answerKey = [
    {
      id: "q1",
      correct_option_index: 0,
      explanation: "Chain rule multiplies by inner derivative 6x.",
    },
    {
      id: "q2",
      correct_option_index: 2,
      explanation: "Second-order units include s⁻¹ as overall rate drops.",
    },
    {
      id: "q3",
      correct_option_index: 3,
      explanation: "SHM acceleration is proportional to displacement toward equilibrium.",
    },
  ];

  const graded = gradeLessonQuiz(answerKey, {
    q1: 0,
    q2: 1,
    q3: 3,
  });

  assert.equal(graded.score, 2);
  assert.equal(graded.totalQuestions, 3);
  assert.equal(graded.percentage, 67);
  assert.equal(graded.results[0]?.isCorrect, true);
  assert.equal(graded.results[1]?.isCorrect, false);
  assert.equal(graded.results[1]?.correctIndex, 2);
  assert.equal(graded.results[2]?.selectedIndex, 3);

  const unansweredOrOutOfRange = gradeLessonQuiz(answerKey, {
    q1: 9,
    q2: "2",
  });
  assert.equal(unansweredOrOutOfRange.score, 0);
  assert.equal(unansweredOrOutOfRange.results[0]?.selectedIndex, null);
  assert.equal(unansweredOrOutOfRange.results[1]?.selectedIndex, null);

  assert.throws(() => gradeLessonQuiz([], {}), /no questions/i);
});

test("Password reset tokens generate high-entropy SHA-256 digests and validate token syntax", async () => {
  const {
    buildPasswordResetPath,
    generatePasswordResetToken,
    hashPasswordResetToken,
    isValidPasswordResetToken,
  } = await import("../lib/password-reset.ts");

  const first = generatePasswordResetToken();
  const second = generatePasswordResetToken();

  assert.notEqual(first.rawToken, second.rawToken);
  assert.notEqual(first.tokenHash, second.tokenHash);
  assert.notEqual(first.rawToken, first.tokenHash);
  assert.equal(first.tokenHash.length, 64);
  assert.equal(hashPasswordResetToken(first.rawToken), first.tokenHash);

  assert.equal(isValidPasswordResetToken(first.rawToken), true);
  assert.equal(isValidPasswordResetToken("too-short"), false);
  assert.equal(isValidPasswordResetToken("invalid spaces token value 1234567890"), false);
  assert.equal(
    buildPasswordResetPath(first.rawToken),
    `/reset-password?token=${encodeURIComponent(first.rawToken)}`
  );
});

test("Upload progress helpers calculate percentages, throughput, ETA, and compact labels", async () => {
  const {
    computeUploadProgress,
    formatBytesCompact,
    formatEtaSeconds,
    formatUploadSpeed,
  } = await import("../lib/upload-client.ts");

  const mid = computeUploadProgress(25 * 1024 * 1024, 100 * 1024 * 1024, 5_000);
  assert.equal(mid.percent, 25);
  assert.equal(mid.bytesPerSecond, 5 * 1024 * 1024);
  assert.equal(mid.etaSeconds, 15);

  const zeroTotal = computeUploadProgress(500, 0, 1_000);
  assert.equal(zeroTotal.percent, 0);
  assert.equal(zeroTotal.etaSeconds, null);

  assert.equal(formatBytesCompact(512), "512 B");
  assert.equal(formatBytesCompact(64 * 1024), "64 KB");
  assert.equal(formatBytesCompact(12.5 * 1024 * 1024), "12.5 MB");
  assert.equal(formatUploadSpeed(0), "Calculating...");
  assert.equal(formatUploadSpeed(2 * 1024 * 1024), "2.0 MB/s");
  assert.equal(formatEtaSeconds(45), "~45s left");
  assert.equal(formatEtaSeconds(125), "~2m 5s left");
  assert.equal(formatEtaSeconds(null), "");
});

test("Transactions CSV builder formats UTF-8 BOM sheets safely and blocks formula injection", async () => {
  const { buildTransactionsCsv, escapeCsvCell } = await import("../lib/csv.ts");

  assert.equal(escapeCsvCell("=cmd|' /C calc'!A0"), "'=cmd|' /C calc'!A0");
  assert.equal(escapeCsvCell("+256772123456"), "'+256772123456");
  assert.equal(escapeCsvCell("@SUM(A1:A2)"), "'@SUM(A1:A2)");
  assert.equal(escapeCsvCell('Term "1", 2027'), '"Term ""1"", 2027"');

  const csv = buildTransactionsCsv([
    {
      created_at: "2026-12-26T10:00:00Z",
      tx_ref: "KSH-001",
      flw_tx_id: "987654",
      student_name: "=EvilName",
      student_email: "student@example.com",
      phone_number: "0772123456",
      network: "MTN",
      holiday_period_name: 'End-of-Year "Long" Holiday',
      subjects_label: "Mathematics | Physics",
      amount_ugx: 63000,
      status: "successful",
    },
  ]);

  assert.ok(csv.startsWith("\uFEFFDate (UTC),Reference,"));
  assert.ok(csv.includes("KSH-001,987654,'=EvilName,student@example.com,0772123456,MTN"));
  assert.ok(csv.includes('"End-of-Year ""Long"" Holiday",Mathematics | Physics,63000,successful'));
});

test("formatMediaSizeLabel displays clean metered-data labels and ignores invalid values", async () => {
  const { formatMediaSizeLabel } = await import("../lib/upload-client.ts");

  assert.equal(formatMediaSizeLabel(38 * 1024 * 1024), "38 MB");
  assert.equal(formatMediaSizeLabel(Math.round(1.2 * 1024 * 1024)), "1.2 MB");
  assert.equal(formatMediaSizeLabel(450 * 1024), "450 KB");
  assert.equal(formatMediaSizeLabel(1024 * 1024 * 1024), "1 GB");
  assert.equal(formatMediaSizeLabel(0), null);
  assert.equal(formatMediaSizeLabel(null), null);
  assert.equal(formatMediaSizeLabel(undefined), null);
});
