import type { NeonQueryFunction } from "@neondatabase/serverless";
import type { FlutterwaveVerifyResponse } from "@/lib/flutterwave";

export type EvaluatedPaymentOutcome = "successful" | "failed" | "pending";

/**
 * Evaluates a Flutterwave /verify payload against our recorded local transaction
 * (`tx_ref`, currency `UGX`, and server-computed `amount_ugx`).
 */
export function evaluateFlutterwaveVerification(
  verification: FlutterwaveVerifyResponse,
  expectedTx: { tx_ref: string; amount_ugx: number }
): EvaluatedPaymentOutcome {
  const data = verification.data;
  if (!data || data.tx_ref !== expectedTx.tx_ref) {
    return "pending";
  }

  if (
    verification.status === "success" &&
    data.status === "successful" &&
    data.currency === "UGX" &&
    Number(data.amount) >= expectedTx.amount_ugx
  ) {
    return "successful";
  }

  if (data.status === "failed" || data.status === "cancelled") {
    return "failed";
  }

  return "pending";
}

export interface SettlementResult {
  settled: boolean;
  alreadyProcessed: boolean;
  conflict: boolean;
  unlockedSubjects: number;
}

/**
 * Atomically marks a transaction as `successful` and unlocks all purchased
 * subjects in `public.subscriptions` using advisory locking and `flw_tx_id`
 * replay protection.
 */
export async function settleSuccessfulTransaction(
  sql: NeonQueryFunction<false, false>,
  params: {
    txId: string;
    studentId: string;
    holidayPeriodId: string;
    subjectIds: string[];
    verifiedFlwTxId: string;
    rawPayloadJson?: string | null;
  }
): Promise<SettlementResult> {
  const txResults = await sql.transaction((txn) => [
    txn`SELECT pg_advisory_xact_lock(90215)`,
    txn`
      WITH updated_tx AS (
        UPDATE public.transactions
        SET
          status = 'successful',
          flw_tx_id = ${params.verifiedFlwTxId},
          raw_webhook_payload = COALESCE(${params.rawPayloadJson ?? null}::jsonb, raw_webhook_payload)
        WHERE id = ${params.txId}::uuid
          AND status <> 'successful'
          AND NOT EXISTS (
            SELECT 1
            FROM public.transactions existing
            WHERE existing.flw_tx_id = ${params.verifiedFlwTxId}
              AND existing.status = 'successful'
              AND existing.id <> ${params.txId}::uuid
          )
        RETURNING id::text
      ),
      inserted_subs AS (
        INSERT INTO public.subscriptions (
          student_id,
          subject_id,
          holiday_period_id,
          transaction_id,
          status
        )
        SELECT
          ${params.studentId}::uuid,
          subj_id,
          ${params.holidayPeriodId}::uuid,
          updated_tx.id::uuid,
          'active'
        FROM updated_tx
        CROSS JOIN unnest(${params.subjectIds}::uuid[]) AS subj_id
        ON CONFLICT (student_id, subject_id, holiday_period_id)
        DO UPDATE SET
          transaction_id = excluded.transaction_id,
          status = 'active'
        RETURNING id::text
      )
      SELECT
        (SELECT id FROM updated_tx) AS updated_id,
        (SELECT count(*)::int FROM inserted_subs) AS unlocked_count
    `,
  ]);

  const outcome = txResults[1]?.[0] as
    | { updated_id: string | null; unlocked_count: number }
    | undefined;

  if (!outcome?.updated_id) {
    const checkRows = (await sql`
      SELECT status
      FROM public.transactions
      WHERE id = ${params.txId}::uuid
      LIMIT 1
    `) as { status: string }[];

    if (checkRows[0]?.status === "successful") {
      return {
        settled: false,
        alreadyProcessed: true,
        conflict: false,
        unlockedSubjects: params.subjectIds.length,
      };
    }

    return {
      settled: false,
      alreadyProcessed: false,
      conflict: true,
      unlockedSubjects: 0,
    };
  }

  return {
    settled: true,
    alreadyProcessed: false,
    conflict: false,
    unlockedSubjects: outcome.unlocked_count || params.subjectIds.length,
  };
}

export async function markTransactionFailed(
  sql: NeonQueryFunction<false, false>,
  params: {
    txId: string;
    flwTxId?: string | null;
    rawPayloadJson?: string | null;
  }
): Promise<void> {
  await sql`
    UPDATE public.transactions
    SET
      status = 'failed',
      flw_tx_id = COALESCE(${params.flwTxId ?? null}, flw_tx_id),
      raw_webhook_payload = COALESCE(${params.rawPayloadJson ?? null}::jsonb, raw_webhook_payload)
    WHERE id = ${params.txId}::uuid
      AND status = 'pending'
  `;
}
