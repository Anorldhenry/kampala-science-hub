import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { MobileMoneyCheckout } from "@/components/MobileMoneyCheckout";
import { PortalHeader } from "@/components/PortalHeader";
import { requireRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import { DEFAULT_HOLIDAY_PERIOD, DEFAULT_SUBJECTS } from "@/lib/subjects";
import type { HolidayPeriod, Subject } from "@/types/database";

async function CheckoutContent() {
  const ctx = await requireRole(["student", "teacher", "admin"], "/checkout");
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
  if (period?.id) {
    const subs = (await sql`
      SELECT subject_id::text
      FROM public.subscriptions
      WHERE student_id = ${ctx.userId}::uuid
        AND holiday_period_id = ${period.id}::uuid
        AND status = 'active'
    `) as { subject_id: string }[];
    subscribedIds = subs.map((s) => s.subject_id);
  }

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
          defaultPhone={ctx.profile.phone_number}
        />
      </main>
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F8FAFC] p-8">
          <div className="mx-auto h-64 max-w-6xl animate-pulse rounded-2xl bg-slate-200" />
        </div>
      }
    >
      <CheckoutContent />
    </Suspense>
  );
}
