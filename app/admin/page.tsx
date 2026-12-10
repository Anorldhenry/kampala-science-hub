import { Suspense } from "react";
import { AdminPanelClient } from "@/components/AdminPanelClient";
import { PortalHeader } from "@/components/PortalHeader";
import { requireRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import type { HolidayPeriod, Profile, Transaction } from "@/types/database";

async function AdminContent() {
  const ctx = await requireRole(["admin"], "/admin");
  await ensureSchemaReady();
  const sql = getSql();

  const [periodRows, profileRows, transactionRows] = await Promise.all([
    sql`
      SELECT
        id::text,
        name,
        start_date::text,
        end_date::text,
        base_price_ugx,
        is_active,
        created_at::text,
        updated_at::text
      FROM public.holiday_periods
      ORDER BY start_date DESC
    `,
    sql`
      SELECT
        id::text,
        email,
        full_name,
        role,
        phone_number,
        created_at::text,
        updated_at::text
      FROM public.profiles
      ORDER BY created_at DESC
    `,
    sql`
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
        created_at::text,
        updated_at::text
      FROM public.transactions
      ORDER BY created_at DESC
      LIMIT 50
    `,
  ]);

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      <PortalHeader
        title="Admin Console"
        role={ctx.role}
        fullName={ctx.profile.full_name}
        email={ctx.email}
      />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <AdminPanelClient
          currentAdminId={ctx.userId}
          holidayPeriods={periodRows as HolidayPeriod[]}
          profiles={profileRows as Profile[]}
          transactions={transactionRows as Transaction[]}
        />
      </main>
    </div>
  );
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F8FAFC] p-8">
          <div className="mx-auto h-40 max-w-6xl animate-pulse rounded-2xl bg-slate-200" />
        </div>
      }
    >
      <AdminContent />
    </Suspense>
  );
}
