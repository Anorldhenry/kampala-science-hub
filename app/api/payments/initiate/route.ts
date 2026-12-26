import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import { initiateUgandaMobileMoneyCharge } from "@/lib/flutterwave";
import {
  calculateUgxBundlePrice,
  detectUgandaNetwork,
  getHolidayDiscountConfig,
  normalizeUgandaPhone,
} from "@/lib/pricing";
import { checkRateLimit } from "@/lib/rate-limit";
import { isValidUuid, parseSafeHttpsUrl } from "@/lib/validation";
import type { MobileNetwork } from "@/types/database";

export async function POST(request: NextRequest) {
  const auth = await requireApiRole(["student", "teacher", "admin"], request);
  if ("error" in auth) return auth.error;

  if (!auth.ctx.email) {
    return NextResponse.json(
      { error: "Account email is required before initiating payment." },
      { status: 400 }
    );
  }

  const rateLimit = checkRateLimit(`pay-init:${auth.ctx.userId}`, 5, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many payment attempts. Please wait a moment and try again." },
      {
        status: 429,
        headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
      }
    );
  }

  let body: { subjectIds?: unknown; phoneNumber?: unknown; network?: unknown };
  try {
    body = (await request.json()) as {
      subjectIds?: unknown;
      phoneNumber?: unknown;
      network?: unknown;
    };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!Array.isArray(body.subjectIds)) {
    return NextResponse.json(
      { error: "subjectIds must be an array of 1 to 4 subject UUIDs." },
      { status: 400 }
    );
  }

  const uniqueSubjectIds = Array.from(
    new Set(body.subjectIds.filter((id): id is string => isValidUuid(id)))
  );

  if (
    uniqueSubjectIds.length < 1 ||
    uniqueSubjectIds.length > 4 ||
    uniqueSubjectIds.length !== body.subjectIds.length
  ) {
    return NextResponse.json(
      { error: "Select between 1 and 4 valid unique subjects." },
      { status: 400 }
    );
  }

  if (typeof body.phoneNumber !== "string") {
    return NextResponse.json(
      { error: "A valid Ugandan phone number is required." },
      { status: 400 }
    );
  }

  if (
    body.network !== undefined &&
    body.network !== "MTN" &&
    body.network !== "AIRTEL"
  ) {
    return NextResponse.json(
      { error: "Mobile Money network must be 'MTN' or 'AIRTEL'." },
      { status: 400 }
    );
  }

  const normalizedPhone = normalizeUgandaPhone(body.phoneNumber);
  const explicitNetwork =
    body.network === "MTN" || body.network === "AIRTEL"
      ? (body.network as MobileNetwork)
      : null;
  const network = explicitNetwork ?? detectUgandaNetwork(body.phoneNumber);

  if (!normalizedPhone || !network) {
    return NextResponse.json(
      {
        error:
          "Enter a valid Ugandan mobile number (07XXXXXXXX) and select MTN MoMo or Airtel Money.",
      },
      { status: 400 }
    );
  }

  await ensureSchemaReady();
  const sql = getSql();

  const periodRows = await sql`
    SELECT
      id::text,
      name,
      base_price_ugx,
      discount_2_percent,
      discount_3_percent,
      discount_4_percent,
      is_active
    FROM public.holiday_periods
    WHERE is_active = true
    LIMIT 1
  `;

  const activePeriod = periodRows[0] as
    | {
        id: string;
        name: string;
        base_price_ugx: number;
        discount_2_percent: number;
        discount_3_percent: number;
        discount_4_percent: number;
        is_active: boolean;
      }
    | undefined;

  if (!activePeriod) {
    return NextResponse.json(
      { error: "No active holiday period is currently open for enrollment." },
      { status: 400 }
    );
  }

  const subjects = (await sql`
    SELECT id::text, name
    FROM public.subjects
    WHERE id = ANY(${uniqueSubjectIds}::uuid[])
  `) as { id: string; name: string }[];

  if (subjects.length !== uniqueSubjectIds.length) {
    return NextResponse.json(
      { error: "One or more selected subjects do not exist." },
      { status: 400 }
    );
  }

  const existingSubs = (await sql`
    SELECT subject_id::text
    FROM public.subscriptions
    WHERE student_id = ${auth.ctx.userId}::uuid
      AND holiday_period_id = ${activePeriod.id}::uuid
      AND status = 'active'
      AND subject_id = ANY(${uniqueSubjectIds}::uuid[])
  `) as { subject_id: string }[];

  if (existingSubs.length > 0) {
    const alreadyIds = new Set(existingSubs.map((s) => s.subject_id));
    const alreadyNames = subjects
      .filter((s) => alreadyIds.has(s.id))
      .map((s) => s.name);

    return NextResponse.json(
      {
        error: `Already subscribed for this holiday period: ${alreadyNames.join(
          ", "
        )}.`,
      },
      { status: 409 }
    );
  }

  // Always recalculate UGX bundle discounts strictly on the server from DB config
  const quote = calculateUgxBundlePrice(
    activePeriod.base_price_ugx,
    subjects.length,
    getHolidayDiscountConfig(activePeriod)
  );

  const txRef = `KSH-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;

  const txRows = await sql`
    INSERT INTO public.transactions (
      student_id,
      holiday_period_id,
      tx_ref,
      amount_ugx,
      network,
      phone_number,
      subject_ids,
      status
    )
    VALUES (
      ${auth.ctx.userId}::uuid,
      ${activePeriod.id}::uuid,
      ${txRef},
      ${quote.totalUgx},
      ${network},
      ${normalizedPhone},
      ${uniqueSubjectIds}::uuid[],
      'pending'
    )
    RETURNING id::text
  `;

  const insertedTx = txRows[0] as { id: string } | undefined;
  if (!insertedTx) {
    return NextResponse.json(
      { error: "Failed to record pending transaction." },
      { status: 500 }
    );
  }

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;

  try {
    const charge = await initiateUgandaMobileMoneyCharge({
      txRef,
      amountUgx: quote.totalUgx,
      network,
      phoneNumberLocal: normalizedPhone,
      email: auth.ctx.email,
      fullName: auth.ctx.profile.full_name || auth.ctx.email,
      redirectUrl: `${appUrl}/dashboard?tx_ref=${encodeURIComponent(txRef)}`,
      meta: {
        student_id: auth.ctx.userId,
        holiday_period_id: activePeriod.id,
        subject_ids: uniqueSubjectIds,
      },
    });

    if (charge.data?.id) {
      await sql`
        UPDATE public.transactions
        SET flw_tx_id = ${String(charge.data.id)}
        WHERE id = ${insertedTx.id}::uuid
      `;
    }

    const safeRedirectUrl = parseSafeHttpsUrl(
      charge.meta?.authorization?.redirect,
      1024
    );

    return NextResponse.json({
      txRef,
      amountUgx: quote.totalUgx,
      subtotalUgx: quote.subtotalUgx,
      discountPercent: quote.discountPercent,
      discountAmountUgx: quote.discountAmountUgx,
      network,
      phoneNumber: normalizedPhone,
      status: "pending",
      holidayPeriodName: activePeriod.name,
      subjects: subjects.map((s) => s.name),
      redirectUrl: safeRedirectUrl,
      message:
        charge.meta?.authorization?.note ||
        `Check your ${network} phone (${normalizedPhone}) and enter your Mobile Money PIN to approve ${quote.totalUgx.toLocaleString(
          "en-UG"
        )} UGX.`,
    });
  } catch (err) {
    await sql`
      UPDATE public.transactions
      SET status = 'failed'
      WHERE id = ${insertedTx.id}::uuid
    `;

    const statusCode =
      err instanceof Error && err.message.includes("FLW_SECRET_KEY")
        ? 503
        : 502;

    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Mobile Money prompt could not be triggered.",
      },
      { status: statusCode }
    );
  }
}
