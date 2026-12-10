import { revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  const auth = await requireApiRole(["admin"]);
  if ("error" in auth) return auth.error;

  let body: {
    name?: unknown;
    startDate?: unknown;
    endDate?: unknown;
    basePriceUgx?: unknown;
    isActive?: unknown;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (
    typeof body.name !== "string" ||
    !body.name.trim() ||
    typeof body.startDate !== "string" ||
    typeof body.endDate !== "string" ||
    typeof body.basePriceUgx !== "number" ||
    !Number.isInteger(body.basePriceUgx) ||
    body.basePriceUgx <= 0
  ) {
    return NextResponse.json(
      {
        error:
          "Valid name, startDate, endDate, and positive UGX price are required.",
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
  const trimmedName = body.name.trim();

  await ensureSchemaReady();
  const sql = getSql();

  try {
    const results = shouldActivate
      ? await sql.transaction((txn) => [
          txn`UPDATE public.holiday_periods SET is_active = false WHERE is_active = true`,
          txn`
            INSERT INTO public.holiday_periods (
              name, start_date, end_date, base_price_ugx, is_active
            )
            VALUES (
              ${trimmedName},
              ${body.startDate}::date,
              ${body.endDate}::date,
              ${body.basePriceUgx},
              true
            )
            RETURNING
              id::text,
              name,
              start_date::text,
              end_date::text,
              base_price_ugx,
              is_active,
              created_at::text,
              updated_at::text
          `,
        ])
      : [
          await sql`
            INSERT INTO public.holiday_periods (
              name, start_date, end_date, base_price_ugx, is_active
            )
            VALUES (
              ${trimmedName},
              ${body.startDate}::date,
              ${body.endDate}::date,
              ${body.basePriceUgx},
              false
            )
            RETURNING
              id::text,
              name,
              start_date::text,
              end_date::text,
              base_price_ugx,
              is_active,
              created_at::text,
              updated_at::text
          `,
        ];

    const period = shouldActivate ? results[1]?.[0] : results[0]?.[0];
    if (!period) {
      return NextResponse.json(
        { error: "Failed to create holiday period." },
        { status: 400 }
      );
    }

    revalidateTag("catalog", "max");
    return NextResponse.json({ period }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to create holiday period.",
      },
      { status: 400 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const auth = await requireApiRole(["admin"]);
  if ("error" in auth) return auth.error;

  let body: {
    id?: unknown;
    basePriceUgx?: unknown;
    isActive?: unknown;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (typeof body.id !== "string" || !UUID_REGEX.test(body.id)) {
    return NextResponse.json(
      { error: "Valid holiday period id is required." },
      { status: 400 }
    );
  }

  let nextPrice: number | null = null;
  if (body.basePriceUgx !== undefined) {
    if (
      typeof body.basePriceUgx !== "number" ||
      !Number.isInteger(body.basePriceUgx) ||
      body.basePriceUgx <= 0
    ) {
      return NextResponse.json(
        { error: "basePriceUgx must be a positive integer." },
        { status: 400 }
      );
    }
    nextPrice = body.basePriceUgx;
  }

  const nextActive =
    typeof body.isActive === "boolean" ? body.isActive : null;

  if (nextPrice === null && nextActive === null) {
    return NextResponse.json(
      { error: "No valid fields to update." },
      { status: 400 }
    );
  }

  await ensureSchemaReady();
  const sql = getSql();

  try {
    const periodRows =
      nextActive === true
        ? (
            await sql.transaction((txn) => [
              txn`UPDATE public.holiday_periods SET is_active = false WHERE is_active = true AND id <> ${body.id}`,
              txn`
                UPDATE public.holiday_periods
                SET
                  base_price_ugx = COALESCE(${nextPrice}, base_price_ugx),
                  is_active = true
                WHERE id = ${body.id}
                RETURNING
                  id::text,
                  name,
                  start_date::text,
                  end_date::text,
                  base_price_ugx,
                  is_active,
                  created_at::text,
                  updated_at::text
              `,
            ])
          )[1]
        : await sql`
            UPDATE public.holiday_periods
            SET
              base_price_ugx = COALESCE(${nextPrice}, base_price_ugx),
              is_active = COALESCE(${nextActive}, is_active)
            WHERE id = ${body.id}
            RETURNING
              id::text,
              name,
              start_date::text,
              end_date::text,
              base_price_ugx,
              is_active,
              created_at::text,
              updated_at::text
          `;

    const period = periodRows?.[0];
    if (!period) {
      return NextResponse.json(
        { error: "Holiday period not found." },
        { status: 404 }
      );
    }

    revalidateTag("catalog", "max");
    return NextResponse.json({ period });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to update holiday period.",
      },
      { status: 400 }
    );
  }
}
