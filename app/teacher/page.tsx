import { Suspense } from "react";
import { PortalHeader } from "@/components/PortalHeader";
import { TeacherStudioClient } from "@/components/TeacherStudioClient";
import { requireRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import { DEFAULT_SUBJECTS } from "@/lib/subjects";
import type { Lesson, LiveSession, Subject } from "@/types/database";

async function TeacherContent() {
  const ctx = await requireRole(["teacher", "admin"], "/teacher");
  await ensureSchemaReady();
  const sql = getSql();

  const [subjectRows, periodRows, lessonRows, sessionRows] = await Promise.all([
    sql`
      SELECT id::text, name, slug, description
      FROM public.subjects
      ORDER BY name ASC
    `,
    sql`
      SELECT id::text
      FROM public.holiday_periods
      WHERE is_active = true
      LIMIT 1
    `,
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
      ORDER BY scheduled_at ASC
    `,
  ]);

  const subjects = subjectRows as Subject[];
  const activeSubjects = subjects.length > 0 ? subjects : DEFAULT_SUBJECTS;
  const activePeriodId = periodRows[0]?.id as string | undefined;

  const counts = new Map<string, number>();
  if (activePeriodId) {
    const statRows = (await sql`
      SELECT subject_id::text, count(*)::int AS cnt
      FROM public.subscriptions
      WHERE holiday_period_id = ${activePeriodId}::uuid
        AND status = 'active'
      GROUP BY subject_id
    `) as { subject_id: string; cnt: number }[];

    statRows.forEach((row) => {
      counts.set(row.subject_id, row.cnt);
    });
  }

  const enrollmentStats = activeSubjects.map((s) => ({
    subjectId: s.id,
    count: counts.get(s.id) ?? 0,
  }));

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      <PortalHeader
        title="Teacher Studio"
        role={ctx.role}
        fullName={ctx.profile.full_name}
        email={ctx.email}
      />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <TeacherStudioClient
          subjects={activeSubjects}
          lessons={lessonRows as Lesson[]}
          liveSessions={sessionRows as LiveSession[]}
          enrollmentStats={enrollmentStats}
        />
      </main>
    </div>
  );
}

export default function TeacherPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F8FAFC] p-8">
          <div className="mx-auto h-40 max-w-6xl animate-pulse rounded-2xl bg-slate-200" />
        </div>
      }
    >
      <TeacherContent />
    </Suspense>
  );
}
