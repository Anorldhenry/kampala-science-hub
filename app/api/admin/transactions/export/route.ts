import { NextResponse, type NextRequest } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { buildTransactionsCsv } from "@/lib/csv";
import { ensureSchemaReady, getSql } from "@/lib/db";
import { isValidUuid, normalizeSafeText } from "@/lib/validation";

const ALLOWED_STATUSES = new Set(["successful", "pending", "failed"]);
const ALLOWED_NETWORKS = new Set(["MTN", "AIRTEL"]);

export async function GET(request: NextRequest) {
  const auth = await requireApiRole(["admin"]);
  if ("error" in auth) return auth.error;

  const periodIdParam = request.nextUrl.searchParams.get("periodId")?.trim();
  const statusParam = request.nextUrl.searchParams.get("status")?.trim();
  const networkParam = request.nextUrl.searchParams.get("network")?.trim();
  const qParam =
    normalizeSafeText(request.nextUrl.searchParams.get("q") ?? "", {
      maxLen: 120,
    }) ?? "";

  const filterPeriodId =
    periodIdParam && periodIdParam !== "all" && isValidUuid(periodIdParam)
      ? periodIdParam
      : null;
  const filterStatus =
    statusParam && ALLOWED_STATUSES.has(statusParam) ? statusParam : null;
  const filterNetwork =
    networkParam && ALLOWED_NETWORKS.has(networkParam) ? networkParam : null;
  const likePattern = qParam ? `%${qParam}%` : null;

  await ensureSchemaReady();
  const sql = getSql();

  const [subjectRows, txRows] = await Promise.all([
    sql`SELECT id::text, name FROM public.subjects ORDER BY name ASC`,
    sql`
      SELECT
        t.created_at::text,
        t.tx_ref,
        t.flw_tx_id,
        COALESCE(p.full_name, '') AS student_name,
        COALESCE(p.email, '') AS student_email,
        t.phone_number,
        t.network,
        COALESCE(hp.name, '') AS holiday_period_name,
        t.subject_ids::text[] AS subject_ids,
        t.amount_ugx,
        t.status
      FROM public.transactions t
      LEFT JOIN public.profiles p ON p.id = t.student_id
      LEFT JOIN public.holiday_periods hp ON hp.id = t.holiday_period_id
      WHERE (${filterPeriodId}::uuid IS NULL OR t.holiday_period_id = ${filterPeriodId}::uuid)
        AND (${filterStatus}::text IS NULL OR t.status = ${filterStatus})
        AND (${filterNetwork}::text IS NULL OR t.network = ${filterNetwork})
        AND (
          ${likePattern}::text IS NULL
          OR t.tx_ref ILIKE ${likePattern}
          OR COALESCE(t.flw_tx_id, '') ILIKE ${likePattern}
          OR t.phone_number ILIKE ${likePattern}
          OR COALESCE(p.full_name, '') ILIKE ${likePattern}
          OR COALESCE(p.email, '') ILIKE ${likePattern}
        )
      ORDER BY t.created_at DESC
    `,
  ]);

  const subjectMap = new Map<string, string>();
  (subjectRows as { id: string; name: string }[]).forEach((s) =>
    subjectMap.set(s.id, s.name)
  );

  const csvRows = (
    txRows as Array<{
      created_at: string;
      tx_ref: string;
      flw_tx_id: string | null;
      student_name: string;
      student_email: string;
      phone_number: string;
      network: string;
      holiday_period_name: string;
      subject_ids: string[];
      amount_ugx: number;
      status: string;
    }>
  ).map((row) => ({
    created_at: row.created_at,
    tx_ref: row.tx_ref,
    flw_tx_id: row.flw_tx_id,
    student_name: row.student_name,
    student_email: row.student_email,
    phone_number: row.phone_number,
    network: row.network,
    holiday_period_name: row.holiday_period_name,
    subjects_label: (row.subject_ids ?? [])
      .map((id) => subjectMap.get(id) ?? id)
      .join(" | "),
    amount_ugx: row.amount_ugx,
    status: row.status,
  }));

  const csvBody = buildTransactionsCsv(csvRows);
  const dateStamp = new Date().toISOString().slice(0, 10);

  return new NextResponse(csvBody, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="kampala-science-transactions-${dateStamp}.csv"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
