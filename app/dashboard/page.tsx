import { Suspense } from "react";
import { PortalHeader } from "@/components/PortalHeader";
import { StudentDashboardClient } from "@/components/StudentDashboardClient";
import { requireRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import { DEFAULT_HOLIDAY_PERIOD, DEFAULT_SUBJECTS } from "@/lib/subjects";
import type {
  HolidayPeriod,
  Lesson,
  LiveSession,
  Subject,
  Transaction,
} from "@/types/database";

function computeDaysRemaining(endDateStr: string): number {
  const endMs = new Date(`${endDateStr}T23:59:59Z`).getTime();
  const diffMs = endMs - Date.now();
  return Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
}

function getUpcomingSessionCutoffIso(): string {
  return new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
}

async function DashboardContent() {
  const ctx = await requireRole(["student", "teacher", "admin"], "/dashboard");
  await ensureSchemaReady();
  const sql = getSql();
  const cutoffIso = getUpcomingSessionCutoffIso();

  const [periodRows, subjectRows, transactionRows] = await Promise.all([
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
      WHERE student_id = ${ctx.userId}::uuid
      ORDER BY created_at DESC
    `,
  ]);

  const period = periodRows[0] as HolidayPeriod | undefined;
  const activePeriod = period ?? DEFAULT_HOLIDAY_PERIOD;
  const subjects = subjectRows as Subject[];
  const activeSubjects = subjects.length > 0 ? subjects : DEFAULT_SUBJECTS;

  let subscribedSubjectIds: string[] = [];
  if (period?.id) {
    const subRows = (await sql`
      SELECT subject_id::text
      FROM public.subscriptions
      WHERE student_id = ${ctx.userId}::uuid
        AND holiday_period_id = ${period.id}::uuid
        AND status = 'active'
    `) as { subject_id: string }[];
    subscribedSubjectIds = subRows.map((s) => s.subject_id);
  }

  const isStaff = ctx.role === "teacher" || ctx.role === "admin";
  let lessons: Lesson[] = [];
  let liveSessions: LiveSession[] = [];

  if (isStaff) {
    const [lessonRows, sessionRows] = await Promise.all([
      sql`
        SELECT
          id::text,
          subject_id::text,
          teacher_id::text,
          title,
          description,
          video_url,
          pdf_url,
          topic_order,
          is_published,
          created_at::text,
          updated_at::text
        FROM public.lessons
        WHERE is_published = true
        ORDER BY topic_order ASC
      `,
      sql`
        SELECT
          id::text,
          subject_id::text,
          teacher_id::text,
          holiday_period_id::text,
          title,
          meeting_url,
          scheduled_at::text,
          duration_minutes,
          created_at::text,
          updated_at::text
        FROM public.live_sessions
        WHERE scheduled_at >= ${cutoffIso}::timestamptz
        ORDER BY scheduled_at ASC
      `,
    ]);
    lessons = lessonRows as Lesson[];
    liveSessions = sessionRows as LiveSession[];
  } else if (subscribedSubjectIds.length > 0) {
    // Strictly gate lessons and live meeting links by verified active subscriptions
    const [lessonRows, sessionRows] = await Promise.all([
      sql`
        SELECT
          id::text,
          subject_id::text,
          teacher_id::text,
          title,
          description,
          video_url,
          pdf_url,
          topic_order,
          is_published,
          created_at::text,
          updated_at::text
        FROM public.lessons
        WHERE is_published = true
          AND subject_id = ANY(${subscribedSubjectIds}::uuid[])
        ORDER BY topic_order ASC
      `,
      sql`
        SELECT
          id::text,
          subject_id::text,
          teacher_id::text,
          holiday_period_id::text,
          title,
          meeting_url,
          scheduled_at::text,
          duration_minutes,
          created_at::text,
          updated_at::text
        FROM public.live_sessions
        WHERE scheduled_at >= ${cutoffIso}::timestamptz
          AND subject_id = ANY(${subscribedSubjectIds}::uuid[])
        ORDER BY scheduled_at ASC
      `,
    ]);
    lessons = lessonRows as Lesson[];
    liveSessions = sessionRows as LiveSession[];
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      <PortalHeader
        title="Student Dashboard"
        role={ctx.role}
        fullName={ctx.profile.full_name}
        email={ctx.email}
      />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <StudentDashboardClient
          studentName={ctx.profile.full_name || ctx.email}
          holidayPeriod={activePeriod}
          daysRemaining={computeDaysRemaining(activePeriod.end_date)}
          subjects={activeSubjects}
          subscribedSubjectIds={subscribedSubjectIds}
          lessons={lessons}
          liveSessions={liveSessions}
          transactions={transactionRows as Transaction[]}
        />
      </main>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F8FAFC] p-8">
          <div className="mx-auto h-40 max-w-6xl animate-pulse rounded-2xl bg-slate-200" />
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
