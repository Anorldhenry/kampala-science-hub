import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { MobileMoneyCheckout } from "@/components/MobileMoneyCheckout";
import { PortalHeader } from "@/components/PortalHeader";
import { requireRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import { normalizeUgandaPhone } from "@/lib/pricing";
import { DEFAULT_HOLIDAY_PERIOD, DEFAULT_SUBJECTS } from "@/lib/subjects";
import type { HolidayPeriod, MobileNetwork, Subject } from "@/types/database";

async function CheckoutContent({
  searchParams,
}: {
  searchParams: Promise<{ subjects?: string; phone?: string }>;
}) {
  const [ctx, params] = await Promise.all([
    requireRole(["student", "teacher", "admin"], "/checkout"),
    searchParams,
  ]);
  await ensureSchemaReady();
  const sql = getSql();

  const [periodRows, subjectRows] = await Promise.all([
    sql`
      SELECT
        id::text,
        name,
        start_date::text,
        end_date::text,
        base_price_ugx,
        discount_2_percent,
        discount_3_percent,
        discount_4_percent,
        is_active
      FROM public.holiday_periods
      WHERE is_active = true
      LIMIT 1
    `,
    sql`
      SELECT id::text, name, slug, description
      FROM public.subjects
      ORDER BY name ASC
    `,
  ]);

  const period = periodRows[0] as HolidayPeriod | undefined;
  const activePeriod = period ?? DEFAULT_HOLIDAY_PERIOD;
  const subjects = subjectRows as Subject[];
  const activeSubjects = subjects.length > 0 ? subjects : DEFAULT_SUBJECTS;

  let subscribedIds: string[] = [];
  let initialPendingTx: {
    txRef: string;
    amountUgx: number;
    network: MobileNetwork;
    phoneNumber: string;
    subjectIds: string[];
  } | null = null;

  if (period?.id) {
    const [subs, pendingRows] = await Promise.all([
      sql`
        SELECT subject_id::text
        FROM public.subscriptions
        WHERE student_id = ${ctx.userId}::uuid
          AND holiday_period_id = ${period.id}::uuid
          AND status = 'active'
      `,
      sql`
        SELECT
          tx_ref,
          amount_ugx,
          network,
          phone_number,
          subject_ids::text[] AS subject_ids
        FROM public.transactions
        WHERE student_id = ${ctx.userId}::uuid
          AND holiday_period_id = ${period.id}::uuid
          AND status = 'pending'
          AND created_at >= now() - interval '24 hours'
        ORDER BY created_at DESC
        LIMIT 1
      `,
    ]);

    subscribedIds = (subs as { subject_id: string }[]).map((s) => s.subject_id);
    const pending = pendingRows[0] as
      | {
          tx_ref: string;
          amount_ugx: number;
          network: MobileNetwork;
          phone_number: string;
          subject_ids: string[];
        }
      | undefined;

    if (
      pending &&
      pending.subject_ids.some((id) => !subscribedIds.includes(id))
    ) {
      initialPendingTx = {
        txRef: pending.tx_ref,
        amountUgx: pending.amount_ugx,
        network: pending.network,
        phoneNumber: pending.phone_number,
        subjectIds: pending.subject_ids,
      };
    }
  }

  const unlockedIds = new Set(
    activeSubjects.filter((s) => !subscribedIds.includes(s.id)).map((s) => s.id)
  );
  const preselectedIds = (params.subjects ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => unlockedIds.has(id));

  const queryPhone = params.phone ? normalizeUgandaPhone(params.phone) : null;
  const defaultPhone = queryPhone ?? ctx.profile.phone_number;

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      <PortalHeader
        title="Mobile Money Checkout"
        role={ctx.role}
        fullName={ctx.profile.full_name}
        email={ctx.email}
      />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="mb-6">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 transition hover:text-[#0F172A]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Dashboard
          </Link>
        </div>

        <MobileMoneyCheckout
          holidayPeriod={activePeriod}
          subjects={activeSubjects}
          subscribedSubjectIds={subscribedIds}
          initialSelectedIds={preselectedIds}
          defaultPhone={defaultPhone}
          initialPendingTx={initialPendingTx}
        />
      </main>
    </div>
  );
}

export default function CheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ subjects?: string; phone?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F8FAFC] p-8">
          <div className="mx-auto h-64 max-w-6xl animate-pulse rounded-2xl bg-slate-200" />
        </div>
      }
    >
      <CheckoutContent searchParams={searchParams} />
    </Suspense>
  );
}
