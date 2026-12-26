import { NextResponse, type NextRequest } from "next/server";
import { getAuditActorName, recordAdminAuditLog } from "@/lib/audit";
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
import { isValidUuid } from "@/lib/validation";

/**
 * Allows an administrator to manually re-verify a pending (or interrupted)
 * Mobile Money transaction directly with Flutterwave and settle subject unlocks.
 */
export async function POST(request: NextRequest) {
  const auth = await requireApiRole(["admin"], request);
  if ("error" in auth) return auth.error;

  let body: { transactionId?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!isValidUuid(body.transactionId)) {
    return NextResponse.json(
      { error: "Valid transactionId is required." },
      { status: 400 }
    );
  }

  await ensureSchemaReady();
  const sql = getSql();

  const rows = await sql`
    SELECT
      t.id::text,
      t.student_id::text,
      t.holiday_period_id::text,
      t.tx_ref,
      t.flw_tx_id,
      t.amount_ugx,
      t.network,
      t.phone_number,
      t.subject_ids::text[] AS subject_ids,
      t.status,
      COALESCE(NULLIF(p.full_name, ''), p.email, t.phone_number) AS student_label
    FROM public.transactions t
    LEFT JOIN public.profiles p ON p.id = t.student_id
    WHERE t.id = ${body.transactionId}::uuid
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
        student_label: string;
      }
    | undefined;

  if (!tx) {
    return NextResponse.json(
      { error: "Transaction not found." },
      { status: 404 }
    );
  }

  if (tx.status === "successful") {
    return NextResponse.json({
      status: "successful",
      alreadySettled: true,
      message: `Transaction ${tx.tx_ref} is already marked successful.`,
    });
  }

  if (!getFlutterwaveSecretKey()) {
    return NextResponse.json(
      {
        error:
          "FLW_SECRET_KEY is not configured on the server. Configure Flutterwave before reconciling.",
      },
      { status: 503 }
    );
  }

  let finalStatus = tx.status;
  let gatewayMessage = "Awaiting customer PIN confirmation on Mobile Money.";
  let unlockedSubjects = 0;

  try {
    const verification = tx.flw_tx_id
      ? await verifyFlutterwaveTransaction(tx.flw_tx_id)
      : await verifyFlutterwaveTransactionByRef(tx.tx_ref);

    const outcome = evaluateFlutterwaveVerification(verification, tx);
    const verifiedId = String(verification.data?.id ?? tx.flw_tx_id ?? "");

    if (outcome === "successful" && verifiedId) {
      const settlement = await settleSuccessfulTransaction(sql, {
        txId: tx.id,
        studentId: tx.student_id,
        holidayPeriodId: tx.holiday_period_id,
        subjectIds: tx.subject_ids,
        verifiedFlwTxId: verifiedId,
      });

      if (settlement.conflict) {
        return NextResponse.json(
          {
            error:
              "Flutterwave transaction ID conflicts with an already settled transaction.",
          },
          { status: 409 }
        );
      }

      finalStatus = "successful";
      unlockedSubjects = settlement.unlockedSubjects;
      gatewayMessage = `Confirmed ${tx.tx_ref} via Flutterwave and unlocked ${unlockedSubjects} subject(s) for ${tx.student_label}.`;
    } else if (outcome === "failed") {
      await markTransactionFailed(sql, {
        txId: tx.id,
        flwTxId: verifiedId || null,
      });
      finalStatus = "failed";
      gatewayMessage = `Flutterwave reports ${tx.tx_ref} as failed or cancelled.`;
    } else {
      gatewayMessage = `Flutterwave still reports ${tx.tx_ref} as ${
        verification.data?.status ?? "pending"
      }.`;
    }

    await recordAdminAuditLog(sql, {
      actorId: auth.ctx.userId,
      actorName: getAuditActorName(auth.ctx),
      action: "payment.reconciled",
      targetType: "transaction",
      targetId: tx.id,
      summary: `Re-verified ${tx.tx_ref} (${tx.student_label}): ${tx.status} -> ${finalStatus}`,
      metadata: {
        txRef: tx.tx_ref,
        previousStatus: tx.status,
        newStatus: finalStatus,
        amountUgx: tx.amount_ugx,
        network: tx.network,
        unlockedSubjects,
      },
    });

    return NextResponse.json({
      transactionId: tx.id,
      txRef: tx.tx_ref,
      previousStatus: tx.status,
      status: finalStatus,
      unlockedSubjects,
      message: gatewayMessage,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not reach Flutterwave verification endpoint.",
      },
      { status: 502 }
    );
  }
}
