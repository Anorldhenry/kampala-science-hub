import { Suspense } from "react";
import {
  AdminPanelClient,
  type AdminLessonRow,
  type AdminLiveSessionRow,
  type AdminSubscriptionRow,
} from "@/components/AdminPanelClient";
import { PortalHeader } from "@/components/PortalHeader";
import { requireRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import { DEFAULT_SUBJECTS } from "@/lib/subjects";
import type {
  AdminAuditLog,
  HolidayPeriod,
  Profile,
  Subject,
  Transaction,
} from "@/types/database";

async function AdminContent() {
  const ctx = await requireRole(["admin"], "/admin");
  await ensureSchemaReady();
  const sql = getSql();

  const [
    periodRows,
    subjectRows,
    profileRows,
    transactionRows,
    subscriptionRows,
    lessonRows,
    liveSessionRows,
    auditLogRows,
  ] = await Promise.all([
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
        is_active,
        created_at::text,
        updated_at::text
      FROM public.holiday_periods
      ORDER BY start_date DESC
    `,
    sql`
      SELECT id::text, name, slug, description
      FROM public.subjects
      ORDER BY name ASC
    `,
    sql`
      SELECT
        id::text,
        email,
        username,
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
    `,
    sql`
      SELECT
        sub.id::text,
        sub.student_id::text,
        sub.subject_id::text,
        sub.holiday_period_id::text,
        sub.status,
        sub.created_at::text,
        subj.name AS subject_name,
        hp.name AS holiday_period_name,
        hp.is_active AS is_active_period
      FROM public.subscriptions sub
      JOIN public.subjects subj ON subj.id = sub.subject_id
      JOIN public.holiday_periods hp ON hp.id = sub.holiday_period_id
      ORDER BY sub.created_at DESC
    `,
    sql`
      SELECT
        l.id::text,
        l.subject_id::text,
        l.teacher_id::text,
        l.title,
        l.description,
        l.video_url,
        l.pdf_url,
        l.topic_order,
        l.is_published,
        l.created_at::text,
        subj.name AS subject_name,
        COALESCE(NULLIF(p.full_name, ''), p.username, p.email) AS teacher_name
      FROM public.lessons l
      JOIN public.subjects subj ON subj.id = l.subject_id
      JOIN public.profiles p ON p.id = l.teacher_id
      ORDER BY l.created_at DESC
    `,
    sql`
      SELECT
        ls.id::text,
        ls.subject_id::text,
        ls.teacher_id::text,
        ls.title,
        ls.meeting_url,
        ls.scheduled_at::text,
        ls.duration_minutes,
        ls.created_at::text,
        subj.name AS subject_name,
        COALESCE(NULLIF(p.full_name, ''), p.username, p.email) AS teacher_name
      FROM public.live_sessions ls
      JOIN public.subjects subj ON subj.id = ls.subject_id
      JOIN public.profiles p ON p.id = ls.teacher_id
      ORDER BY ls.scheduled_at DESC
    `,
    sql`
      SELECT
        id::text,
        actor_id::text,
        actor_name,
        action,
        target_type,
        target_id,
        summary,
        metadata,
        created_at::text
      FROM public.admin_audit_logs
      ORDER BY created_at DESC
      LIMIT 250
    `,
  ]);

  const activeSubjects =
    (subjectRows as Subject[]).length > 0
      ? (subjectRows as Subject[])
      : DEFAULT_SUBJECTS;

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      <PortalHeader
        title="Admin Console"
        role={ctx.role}
        fullName={ctx.profile.full_name}
        email={ctx.email}
      />

      <main className="mx-auto max-w-[1400px] px-4 py-8 sm:px-6 lg:px-8">
        <AdminPanelClient
          currentAdminId={ctx.userId}
          holidayPeriods={periodRows as HolidayPeriod[]}
          subjects={activeSubjects}
          profiles={profileRows as Profile[]}
          transactions={transactionRows as Transaction[]}
          subscriptions={subscriptionRows as AdminSubscriptionRow[]}
          lessons={lessonRows as AdminLessonRow[]}
          liveSessions={liveSessionRows as AdminLiveSessionRow[]}
          auditLogs={auditLogRows as AdminAuditLog[]}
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
          <div className="mx-auto h-40 max-w-7xl animate-pulse rounded-2xl bg-slate-200" />
        </div>
      }
    >
      <AdminContent />
    </Suspense>
  );
}
