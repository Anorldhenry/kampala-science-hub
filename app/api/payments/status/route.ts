import { NextResponse, type NextRequest } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import { checkRateLimit } from "@/lib/rate-limit";

export async function GET(request: NextRequest) {
  const auth = await requireApiRole(["student", "teacher", "admin"]);
  if ("error" in auth) return auth.error;

  const txRef = request.nextUrl.searchParams.get("tx_ref");
  if (!txRef) {
    return NextResponse.json(
      { error: "tx_ref query parameter is required." },
      { status: 400 }
    );
  }

  const rateLimit = checkRateLimit(`pay-status:${auth.ctx.userId}`, 30, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many status requests." },
      {
        status: 429,
        headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
      }
    );
  }

  await ensureSchemaReady();
  const sql = getSql();

  const rows = await sql`
    SELECT
      tx_ref,
      amount_ugx,
      network,
      phone_number,
      subject_ids::text[] AS subject_ids,
      status,
      updated_at::text
    FROM public.transactions
    WHERE tx_ref = ${txRef}
      AND student_id = ${auth.ctx.userId}::uuid
    LIMIT 1
  `;

  const tx = rows[0] as
    | {
        tx_ref: string;
        amount_ugx: number;
        network: string;
        phone_number: string;
        subject_ids: string[];
        status: string;
        updated_at: string;
      }
    | undefined;

  if (!tx) {
    return NextResponse.json(
      { error: "Transaction not found." },
      { status: 404 }
    );
  }

  return NextResponse.json({
    txRef: tx.tx_ref,
    amountUgx: tx.amount_ugx,
    network: tx.network,
    phoneNumber: tx.phone_number,
    subjectIds: tx.subject_ids,
    status: tx.status,
    updatedAt: tx.updated_at,
  });
}
