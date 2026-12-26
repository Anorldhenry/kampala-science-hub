import { NextResponse, type NextRequest } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import {
  getFlutterwaveSecretKey,
  verifyFlutterwaveTransaction,
  verifyFlutterwaveTransactionByRef,
} from "@/lib/flutterwave";
import {
  evaluateFlutterwaveVerification,
  markTransactionFailed,
  settleSuccessfulTransaction,
} from "@/lib/payment-settlement";
import { checkRateLimit } from "@/lib/rate-limit";

export async function GET(request: NextRequest) {
  const auth = await requireApiRole(["student", "teacher", "admin"]);
  if ("error" in auth) return auth.error;

  const txRef = request.nextUrl.searchParams.get("tx_ref")?.trim();
  if (!txRef || txRef.length > 80 || !/^[A-Za-z0-9-]+$/.test(txRef)) {
    return NextResponse.json(
      { error: "A valid tx_ref query parameter is required." },
      { status: 400 }
    );
  }

  const refreshParam = request.nextUrl.searchParams.get("refresh");
  const shouldRefresh = refreshParam === "1" || refreshParam === "true";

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
      id::text,
      student_id::text,
      holiday_period_id::text,
      tx_ref,
      flw_tx_id,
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
        id: string;
        student_id: string;
        holiday_period_id: string;
        tx_ref: string;
        flw_tx_id: string | null;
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

  let currentStatus = tx.status;
  let gatewayChecked = false;
  let gatewayMessage: string | null = null;
  let unlockedSubjects: number | undefined;

  if (currentStatus === "pending" && shouldRefresh) {
    if (!getFlutterwaveSecretKey()) {
      gatewayMessage =
        "Gateway verification key is not configured on the server.";
    } else {
      try {
        const verification = tx.flw_tx_id
          ? await verifyFlutterwaveTransaction(tx.flw_tx_id)
          : await verifyFlutterwaveTransactionByRef(tx.tx_ref);
        gatewayChecked = true;

        const outcome = evaluateFlutterwaveVerification(verification, tx);
        if (outcome === "successful") {
          const verifiedId = String(
            verification.data?.id ?? tx.flw_tx_id ?? ""
          );
          if (verifiedId) {
            const settlement = await settleSuccessfulTransaction(sql, {
              txId: tx.id,
              studentId: tx.student_id,
              holidayPeriodId: tx.holiday_period_id,
              subjectIds: tx.subject_ids,
              verifiedFlwTxId: verifiedId,
            });
            if (!settlement.conflict) {
              currentStatus = "successful";
              unlockedSubjects = settlement.unlockedSubjects;
              gatewayMessage = "Payment confirmed and subjects unlocked.";
            } else {
              gatewayMessage =
                "Unable to credit duplicate gateway transaction ID.";
            }
          }
        } else if (outcome === "failed") {
          await markTransactionFailed(sql, {
            txId: tx.id,
            flwTxId: verification.data?.id
              ? String(verification.data.id)
              : tx.flw_tx_id,
          });
          currentStatus = "failed";
          gatewayMessage = "Mobile Money payment failed or was cancelled.";
        } else {
          gatewayMessage =
            "Payment is still awaiting PIN confirmation on your phone.";
        }
      } catch (err) {
        gatewayMessage =
          err instanceof Error
            ? err.message
            : "Could not reach Flutterwave to verify status.";
      }
    }
  }

  return NextResponse.json({
    txRef: tx.tx_ref,
    amountUgx: tx.amount_ugx,
    network: tx.network,
    phoneNumber: tx.phone_number,
    subjectIds: tx.subject_ids,
    status: currentStatus,
    updatedAt: tx.updated_at,
    gatewayChecked,
    gatewayMessage,
    unlockedSubjects,
  });
}
