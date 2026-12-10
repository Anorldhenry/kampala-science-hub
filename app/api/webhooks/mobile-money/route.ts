import { NextResponse, type NextRequest } from "next/server";
import { ensureSchemaReady, getSql, hasNeonConfig } from "@/lib/db";
import {
  verifyFlutterwaveTransaction,
  verifyFlutterwaveWebhookSignature,
} from "@/lib/flutterwave";

interface FlutterwaveWebhookPayload {
  event?: string;
  data?: {
    id?: number | string;
    tx_ref?: string;
    status?: string;
    amount?: number;
    currency?: string;
  };
}

export async function POST(request: NextRequest) {
  const signature = request.headers.get("verif-hash");
  if (!verifyFlutterwaveWebhookSignature(signature)) {
    return NextResponse.json(
      { error: "Invalid webhook signature." },
      { status: 401 }
    );
  }

  if (!hasNeonConfig()) {
    return NextResponse.json(
      { error: "Neon DATABASE_URL configuration is missing." },
      { status: 503 }
    );
  }

  let payload: FlutterwaveWebhookPayload;
  try {
    payload = (await request.json()) as FlutterwaveWebhookPayload;
  } catch {
    return NextResponse.json(
      { error: "Malformed webhook JSON payload." },
      { status: 400 }
    );
  }

  const txRef = payload.data?.tx_ref;
  const flwTxId = payload.data?.id;

  if (!txRef || !flwTxId) {
    return NextResponse.json(
      { error: "Webhook payload missing transaction id or tx_ref." },
      { status: 400 }
    );
  }

  await ensureSchemaReady();
  const sql = getSql();

  const txRows = await sql`
    SELECT
      id::text,
      student_id::text,
      holiday_period_id::text,
      tx_ref,
      amount_ugx,
      subject_ids::text[] AS subject_ids,
      status
    FROM public.transactions
    WHERE tx_ref = ${txRef}
    LIMIT 1
  `;

  const tx = txRows[0] as
    | {
        id: string;
        student_id: string;
        holiday_period_id: string;
        tx_ref: string;
        amount_ugx: number;
        subject_ids: string[];
        status: string;
      }
    | undefined;

  if (!tx) {
    return NextResponse.json(
      { error: "Referenced transaction not found." },
      { status: 404 }
    );
  }

  // Idempotent return if this webhook was already processed
  if (tx.status === "successful") {
    return NextResponse.json({ received: true, alreadyProcessed: true });
  }

  // Re-verify transaction directly with Flutterwave before unlocking subjects
  let verification;
  try {
    verification = await verifyFlutterwaveTransaction(flwTxId);
  } catch {
    return NextResponse.json(
      { error: "Gateway transaction verification failed." },
      { status: 502 }
    );
  }

  const verifiedData = verification.data;
  const isVerifiedSuccess =
    verification.status === "success" &&
    verifiedData?.status === "successful" &&
    verifiedData?.tx_ref === tx.tx_ref &&
    verifiedData?.currency === "UGX" &&
    Number(verifiedData?.amount) >= tx.amount_ugx;

  const rawJson = JSON.stringify(payload);

  if (!isVerifiedSuccess) {
    await sql`
      UPDATE public.transactions
      SET
        status = 'failed',
        flw_tx_id = ${String(flwTxId)},
        raw_webhook_payload = ${rawJson}::jsonb
      WHERE id = ${tx.id}::uuid
    `;

    return NextResponse.json({ received: true, status: "failed" });
  }

  await sql.transaction((txn) => [
    txn`
      UPDATE public.transactions
      SET
        status = 'successful',
        flw_tx_id = ${String(verifiedData.id)},
        raw_webhook_payload = ${rawJson}::jsonb
      WHERE id = ${tx.id}::uuid
    `,
    txn`
      INSERT INTO public.subscriptions (
        student_id,
        subject_id,
        holiday_period_id,
        transaction_id,
        status
      )
      SELECT
        ${tx.student_id}::uuid,
        subj_id,
        ${tx.holiday_period_id}::uuid,
        ${tx.id}::uuid,
        'active'
      FROM unnest(${tx.subject_ids}::uuid[]) AS subj_id
      ON CONFLICT (student_id, subject_id, holiday_period_id)
      DO UPDATE SET
        transaction_id = excluded.transaction_id,
        status = 'active'
    `,
  ]);

  return NextResponse.json({
    received: true,
    status: "successful",
    unlockedSubjects: tx.subject_ids.length,
  });
}
