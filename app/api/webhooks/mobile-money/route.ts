import { NextResponse, type NextRequest } from "next/server";
import { ensureSchemaReady, getSql, hasNeonConfig } from "@/lib/db";
import {
  verifyFlutterwaveTransaction,
  verifyFlutterwaveWebhookSignature,
} from "@/lib/flutterwave";
import {
  evaluateFlutterwaveVerification,
  markTransactionFailed,
  settleSuccessfulTransaction,
} from "@/lib/payment-settlement";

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

  const txRef = typeof payload.data?.tx_ref === "string" ? payload.data.tx_ref.trim() : "";
  const flwTxId =
    typeof payload.data?.id === "string" || typeof payload.data?.id === "number"
      ? payload.data.id
      : null;

  if (!txRef || txRef.length > 80 || flwTxId === null || String(flwTxId).length === 0) {
    return NextResponse.json(
      { error: "Webhook payload missing valid transaction id or tx_ref." },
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

  const outcome = evaluateFlutterwaveVerification(verification, tx);
  const rawJson = JSON.stringify(payload);

  if (outcome !== "successful") {
    if (
      outcome === "failed" ||
      payload.data?.status === "failed" ||
      payload.data?.status === "cancelled"
    ) {
      await markTransactionFailed(sql, {
        txId: tx.id,
        flwTxId: String(flwTxId),
        rawPayloadJson: rawJson,
      });
      return NextResponse.json({ received: true, status: "failed" });
    }

    return NextResponse.json({ received: true, status: "pending" });
  }

  const verifiedId = String(verification.data?.id ?? flwTxId);

  try {
    const settlement = await settleSuccessfulTransaction(sql, {
      txId: tx.id,
      studentId: tx.student_id,
      holidayPeriodId: tx.holiday_period_id,
      subjectIds: tx.subject_ids,
      verifiedFlwTxId: verifiedId,
      rawPayloadJson: rawJson,
    });

    if (settlement.conflict) {
      return NextResponse.json(
        { error: "Gateway transaction ID already credited or transaction finalized." },
        { status: 409 }
      );
    }

    if (settlement.alreadyProcessed) {
      return NextResponse.json({ received: true, alreadyProcessed: true });
    }

    return NextResponse.json({
      received: true,
      status: "successful",
      unlockedSubjects: settlement.unlockedSubjects,
    });
  } catch (err) {
    console.error("Webhook settlement error:", err);
    return NextResponse.json(
      { error: "Failed to finalize payment transaction." },
      { status: 500 }
    );
  }
}
