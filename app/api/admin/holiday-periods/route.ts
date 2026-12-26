import { revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { getAuditActorName, recordAdminAuditLog } from "@/lib/audit";
import { requireApiRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import {
  isValidDiscountPercent,
  isValidIsoDate,
  isValidUuid,
  normalizeSafeText,
} from "@/lib/validation";

export async function POST(request: NextRequest) {
  const auth = await requireApiRole(["admin"], request);
  if ("error" in auth) return auth.error;

  let body: {
    name?: unknown;
    startDate?: unknown;
    endDate?: unknown;
    basePriceUgx?: unknown;
    discount2Percent?: unknown;
    discount3Percent?: unknown;
    discount4Percent?: unknown;
    isActive?: unknown;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const trimmedName = normalizeSafeText(body.name, { minLen: 2, maxLen: 120 });
  const discount2Percent =
    body.discount2Percent === undefined ? 10 : body.discount2Percent;
  const discount3Percent =
    body.discount3Percent === undefined ? 15 : body.discount3Percent;
  const discount4Percent =
    body.discount4Percent === undefined ? 25 : body.discount4Percent;

  if (
    !trimmedName ||
    !isValidIsoDate(body.startDate) ||
    !isValidIsoDate(body.endDate) ||
    typeof body.basePriceUgx !== "number" ||
    !Number.isInteger(body.basePriceUgx) ||
    body.basePriceUgx < 1000 ||
    body.basePriceUgx > 10_000_000
  ) {
    return NextResponse.json(
      {
        error:
          "Valid term name (2–120 chars), valid YYYY-MM-DD dates, and UGX price (1,000–10,000,000) are required.",
      },
      { status: 400 }
    );
  }

  if (
    !isValidDiscountPercent(discount2Percent) ||
    !isValidDiscountPercent(discount3Percent) ||
    !isValidDiscountPercent(discount4Percent)
  ) {
    return NextResponse.json(
      {
        error:
          "Subject discounts for 2, 3, and 4 subjects must be whole percentages between 0% and 95%. Single-subject enrollment has no discount (0%).",
      },
      { status: 400 }
    );
  }

  if (body.endDate < body.startDate) {
    return NextResponse.json(
      { error: "End date must be on or after start date." },
      { status: 400 }
    );
  }

  const shouldActivate = body.isActive === true;

  await ensureSchemaReady();
  const sql = getSql();

  try {
    const results = shouldActivate
      ? await sql.transaction((txn) => [
          txn`SELECT pg_advisory_xact_lock(90213)`,
          txn`UPDATE public.holiday_periods SET is_active = false WHERE is_active = true`,
          txn`
            INSERT INTO public.holiday_periods (
              name,
              start_date,
              end_date,
              base_price_ugx,
              discount_2_percent,
              discount_3_percent,
              discount_4_percent,
              is_active
            )
            VALUES (
              ${trimmedName},
              ${body.startDate}::date,
              ${body.endDate}::date,
              ${body.basePriceUgx},
              ${discount2Percent},
              ${discount3Percent},
              ${discount4Percent},
              true
            )
            RETURNING
              id::text,
              name,
              start_date::text,
              end_date::text,
              base_price_ugx,
              discount_2_percent,
              discount_3_percent,
              discount_4_percent,
              is_active,
              created_at::text,
              updated_at::text
          `,
        ])
      : [
          await sql`
            INSERT INTO public.holiday_periods (
              name,
              start_date,
              end_date,
              base_price_ugx,
              discount_2_percent,
              discount_3_percent,
              discount_4_percent,
              is_active
            )
            VALUES (
              ${trimmedName},
              ${body.startDate}::date,
              ${body.endDate}::date,
              ${body.basePriceUgx},
              ${discount2Percent},
              ${discount3Percent},
              ${discount4Percent},
              false
            )
            RETURNING
              id::text,
              name,
              start_date::text,
              end_date::text,
              base_price_ugx,
              discount_2_percent,
              discount_3_percent,
              discount_4_percent,
              is_active,
              created_at::text,
              updated_at::text
          `,
        ];

    const period = (shouldActivate ? results[2]?.[0] : results[0]?.[0]) as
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
    if (!period) {
      return NextResponse.json(
        { error: "Failed to create holiday period." },
        { status: 400 }
      );
    }

    await recordAdminAuditLog(sql, {
      actorId: auth.ctx.userId,
      actorName: getAuditActorName(auth.ctx),
      action: "holiday.created",
      targetType: "holiday_period",
      targetId: period.id,
      summary: `Created term "${period.name}" at UGX ${period.base_price_ugx.toLocaleString()} (discounts: ${period.discount_2_percent}%/${period.discount_3_percent}%/${period.discount_4_percent}%; active: ${period.is_active})`,
      metadata: {
        basePriceUgx: period.base_price_ugx,
        discounts: [
          period.discount_2_percent,
          period.discount_3_percent,
          period.discount_4_percent,
        ],
        isActive: period.is_active,
      },
    });

    revalidateTag("catalog", { expire: 0 });
    return NextResponse.json({ period }, { status: 201 });
  } catch (err) {
    console.error("Create holiday period error:", err);
    return NextResponse.json(
      { error: "Failed to create holiday period. Check dates and values." },
      { status: 400 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const auth = await requireApiRole(["admin"], request);
  if ("error" in auth) return auth.error;

  let body: {
    id?: unknown;
    name?: unknown;
    startDate?: unknown;
    endDate?: unknown;
    basePriceUgx?: unknown;
    discount2Percent?: unknown;
    discount3Percent?: unknown;
    discount4Percent?: unknown;
    isActive?: unknown;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!isValidUuid(body.id)) {
    return NextResponse.json(
      { error: "Valid holiday period id is required." },
      { status: 400 }
    );
  }

  let nextName: string | null = null;
  if (body.name !== undefined) {
    nextName = normalizeSafeText(body.name, { minLen: 2, maxLen: 120 });
    if (!nextName) {
      return NextResponse.json(
        { error: "Holiday period name must be 2–120 characters." },
        { status: 400 }
      );
    }
  }

  let nextStartDate: string | null = null;
  if (body.startDate !== undefined) {
    if (!isValidIsoDate(body.startDate)) {
      return NextResponse.json(
        { error: "Start date must be a valid YYYY-MM-DD date." },
        { status: 400 }
      );
    }
    nextStartDate = body.startDate;
  }

  let nextEndDate: string | null = null;
  if (body.endDate !== undefined) {
    if (!isValidIsoDate(body.endDate)) {
      return NextResponse.json(
        { error: "End date must be a valid YYYY-MM-DD date." },
        { status: 400 }
      );
    }
    nextEndDate = body.endDate;
  }

  let nextPrice: number | null = null;
  if (body.basePriceUgx !== undefined) {
    if (
      typeof body.basePriceUgx !== "number" ||
      !Number.isInteger(body.basePriceUgx) ||
      body.basePriceUgx < 1000 ||
      body.basePriceUgx > 10_000_000
    ) {
      return NextResponse.json(
        { error: "basePriceUgx must be an integer between 1,000 and 10,000,000 UGX." },
        { status: 400 }
      );
    }
    nextPrice = body.basePriceUgx;
  }

  let nextDiscount2: number | null = null;
  if (body.discount2Percent !== undefined) {
    if (!isValidDiscountPercent(body.discount2Percent)) {
      return NextResponse.json(
        { error: "2-subject discount must be an integer between 0% and 95%." },
        { status: 400 }
      );
    }
    nextDiscount2 = body.discount2Percent;
  }

  let nextDiscount3: number | null = null;
  if (body.discount3Percent !== undefined) {
    if (!isValidDiscountPercent(body.discount3Percent)) {
      return NextResponse.json(
        { error: "3-subject discount must be an integer between 0% and 95%." },
        { status: 400 }
      );
    }
    nextDiscount3 = body.discount3Percent;
  }

  let nextDiscount4: number | null = null;
  if (body.discount4Percent !== undefined) {
    if (!isValidDiscountPercent(body.discount4Percent)) {
      return NextResponse.json(
        { error: "4-subject discount must be an integer between 0% and 95%." },
        { status: 400 }
      );
    }
    nextDiscount4 = body.discount4Percent;
  }

  const nextActive =
    typeof body.isActive === "boolean" ? body.isActive : null;

  if (
    nextName === null &&
    nextStartDate === null &&
    nextEndDate === null &&
    nextPrice === null &&
    nextDiscount2 === null &&
    nextDiscount3 === null &&
    nextDiscount4 === null &&
    nextActive === null
  ) {
    return NextResponse.json(
      { error: "No valid fields to update." },
      { status: 400 }
    );
  }

  await ensureSchemaReady();
  const sql = getSql();

  const existingRows = (await sql`
    SELECT start_date::text, end_date::text, is_active
    FROM public.holiday_periods
    WHERE id = ${body.id}::uuid
    LIMIT 1
  `) as { start_date: string; end_date: string; is_active: boolean }[];

  const existing = existingRows[0];
  if (!existing) {
    return NextResponse.json(
      { error: "Holiday period not found." },
      { status: 404 }
    );
  }

  if (existing.is_active && nextActive === false) {
    return NextResponse.json(
      {
        error:
          "Activate another holiday period before deactivating the currently active term.",
      },
      { status: 409 }
    );
  }

  const finalStartDate = nextStartDate ?? existing.start_date;
  const finalEndDate = nextEndDate ?? existing.end_date;
  if (finalEndDate < finalStartDate) {
    return NextResponse.json(
      { error: "End date must be on or after start date." },
      { status: 400 }
    );
  }

  try {
    const periodRows =
      nextActive === true
        ? (
            await sql.transaction((txn) => [
              txn`SELECT pg_advisory_xact_lock(90213)`,
              txn`UPDATE public.holiday_periods SET is_active = false WHERE is_active = true AND id <> ${body.id}::uuid`,
              txn`
                UPDATE public.holiday_periods
                SET
                  name = COALESCE(${nextName}, name),
                  start_date = COALESCE(${nextStartDate}::date, start_date),
                  end_date = COALESCE(${nextEndDate}::date, end_date),
                  base_price_ugx = COALESCE(${nextPrice}, base_price_ugx),
                  discount_2_percent = COALESCE(${nextDiscount2}, discount_2_percent),
                  discount_3_percent = COALESCE(${nextDiscount3}, discount_3_percent),
                  discount_4_percent = COALESCE(${nextDiscount4}, discount_4_percent),
                  is_active = true
                WHERE id = ${body.id}::uuid
                RETURNING
                  id::text,
                  name,
                  start_date::text,
                  end_date::text,
                  base_price_ugx,
                  discount_2_percent,
                  discount_3_percent,
                  discount_4_percent,
                  is_active,
                  created_at::text,
                  updated_at::text
              `,
            ])
          )[2]
        : await sql`
            UPDATE public.holiday_periods
            SET
              name = COALESCE(${nextName}, name),
              start_date = COALESCE(${nextStartDate}::date, start_date),
              end_date = COALESCE(${nextEndDate}::date, end_date),
              base_price_ugx = COALESCE(${nextPrice}, base_price_ugx),
              discount_2_percent = COALESCE(${nextDiscount2}, discount_2_percent),
              discount_3_percent = COALESCE(${nextDiscount3}, discount_3_percent),
              discount_4_percent = COALESCE(${nextDiscount4}, discount_4_percent),
              is_active = COALESCE(${nextActive}, is_active)
            WHERE id = ${body.id}::uuid
            RETURNING
              id::text,
              name,
              start_date::text,
              end_date::text,
              base_price_ugx,
              discount_2_percent,
              discount_3_percent,
              discount_4_percent,
              is_active,
              created_at::text,
              updated_at::text
          `;

    const period = periodRows?.[0] as
      | {
          id: string;
          name: string;
          start_date: string;
          end_date: string;
          base_price_ugx: number;
          discount_2_percent: number;
          discount_3_percent: number;
          discount_4_percent: number;
          is_active: boolean;
        }
      | undefined;
    if (!period) {
      return NextResponse.json(
        { error: "Holiday period not found." },
        { status: 404 }
      );
    }

    await recordAdminAuditLog(sql, {
      actorId: auth.ctx.userId,
      actorName: getAuditActorName(auth.ctx),
      action: "holiday.updated",
      targetType: "holiday_period",
      targetId: period.id,
      summary: `Updated "${period.name}": UGX ${period.base_price_ugx.toLocaleString()} | Discounts ${period.discount_2_percent}%/${period.discount_3_percent}%/${period.discount_4_percent}% | ${period.start_date}..${period.end_date}${period.is_active ? " [ACTIVE]" : ""}`,
      metadata: {
        basePriceUgx: period.base_price_ugx,
        discount2Percent: period.discount_2_percent,
        discount3Percent: period.discount_3_percent,
        discount4Percent: period.discount_4_percent,
        isActive: period.is_active,
      },
    });

    revalidateTag("catalog", { expire: 0 });
    return NextResponse.json({ period });
  } catch (err) {
    console.error("Update holiday period error:", err);
    return NextResponse.json(
      { error: "Failed to update holiday period." },
      { status: 400 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await requireApiRole(["admin"], request);
  if ("error" in auth) return auth.error;

  const periodId = request.nextUrl.searchParams.get("id");
  if (!isValidUuid(periodId)) {
    return NextResponse.json(
      { error: "Valid holiday period id is required." },
      { status: 400 }
    );
  }

  await ensureSchemaReady();
  const sql = getSql();

  const targetRows = (await sql`
    SELECT
      hp.id::text,
      hp.is_active,
      (SELECT count(*)::int FROM public.transactions t WHERE t.holiday_period_id = hp.id) AS tx_count
    FROM public.holiday_periods hp
    WHERE hp.id = ${periodId}::uuid
    LIMIT 1
  `) as { id: string; is_active: boolean; tx_count: number }[];

  const target = targetRows[0];
  if (!target) {
    return NextResponse.json(
      { error: "Holiday period not found." },
      { status: 404 }
    );
  }

  if (target.is_active) {
    return NextResponse.json(
      {
        error:
          "Activate another holiday period before deleting the currently active term.",
      },
      { status: 409 }
    );
  }

  if (target.tx_count > 0) {
    return NextResponse.json(
      {
        error:
          "Cannot delete this holiday period because it already has recorded Mobile Money transactions.",
      },
      { status: 409 }
    );
  }

  try {
    const deleted = await sql`
      DELETE FROM public.holiday_periods
      WHERE id = ${periodId}::uuid
      RETURNING id::text, name
    `;
    const deletedPeriod = deleted[0] as { id: string; name: string } | undefined;
    if (!deletedPeriod) {
      return NextResponse.json(
        { error: "Holiday period not found." },
        { status: 404 }
      );
    }

    await recordAdminAuditLog(sql, {
      actorId: auth.ctx.userId,
      actorName: getAuditActorName(auth.ctx),
      action: "holiday.deleted",
      targetType: "holiday_period",
      targetId: deletedPeriod.id,
      summary: `Deleted unused holiday period "${deletedPeriod.name}"`,
    });

    revalidateTag("catalog", { expire: 0 });
    return NextResponse.json({ deleted: true });
  } catch (err) {
    console.error("Delete holiday period error:", err);
    return NextResponse.json(
      { error: "Unable to delete holiday period." },
      { status: 409 }
    );
  }
}
