import { Suspense } from "react";
import { PortalHeader } from "@/components/PortalHeader";
import { TeacherStudioClient } from "@/components/TeacherStudioClient";
import { requireRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import { DEFAULT_SUBJECTS } from "@/lib/subjects";
import type {
  Lesson,
  LessonQuestion,
  LiveSession,
  Subject,
  TeacherQuizQuestion,
} from "@/types/database";

interface TeacherInboxQuestion extends LessonQuestion {
  lesson_title: string;
  subject_id: string;
}

async function TeacherContent() {
  const ctx = await requireRole(["teacher", "admin"], "/teacher");
  await ensureSchemaReady();
  const sql = getSql();

  const isAdmin = ctx.role === "admin";

  const [
    subjectRows,
    periodRows,
    lessonRows,
    sessionRows,
    slotRows,
    quizRows,
    questionRows,
  ] = await Promise.all([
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
    isAdmin
      ? sql`
          SELECT
            id::text,
            subject_id::text,
            teacher_id::text,
            title,
            description,
            video_url,
            video_size_bytes::double precision AS video_size_bytes,
            pdf_url,
            pdf_size_bytes::double precision AS pdf_size_bytes,
            topic_order,
            class_level,
            unit_name,
            is_free_preview,
            is_published,
            created_at::text,
            updated_at::text
          FROM public.lessons
          ORDER BY topic_order ASC, created_at DESC
        `
      : sql`
          SELECT
            id::text,
            subject_id::text,
            teacher_id::text,
            title,
            description,
            video_url,
            video_size_bytes::double precision AS video_size_bytes,
            pdf_url,
            pdf_size_bytes::double precision AS pdf_size_bytes,
            topic_order,
            class_level,
            unit_name,
            is_free_preview,
            is_published,
            created_at::text,
            updated_at::text
          FROM public.lessons
          WHERE teacher_id = ${ctx.userId}::uuid
          ORDER BY topic_order ASC, created_at DESC
        `,
    isAdmin
      ? sql`
          SELECT
            id::text,
            subject_id::text,
            teacher_id::text,
            holiday_period_id::text,
            title,
            meeting_url,
            scheduled_at::text,
            duration_minutes,
            class_level,
            created_at::text,
            updated_at::text
          FROM public.live_sessions
          ORDER BY scheduled_at ASC
        `
      : sql`
          SELECT
            id::text,
            subject_id::text,
            teacher_id::text,
            holiday_period_id::text,
            title,
            meeting_url,
            scheduled_at::text,
            duration_minutes,
            class_level,
            created_at::text,
            updated_at::text
          FROM public.live_sessions
          WHERE teacher_id = ${ctx.userId}::uuid
          ORDER BY scheduled_at ASC
        `,
    sql`
      SELECT
        id::text,
        subject_id::text,
        title,
        scheduled_at::text,
        duration_minutes
      FROM public.live_sessions
      ORDER BY scheduled_at ASC
    `,
    isAdmin
      ? sql`
          SELECT
            q.id::text,
            q.lesson_id::text,
            q.question,
            q.options,
            q.correct_option_index,
            q.explanation,
            q.question_order
          FROM public.lesson_quizzes q
          ORDER BY q.question_order ASC, q.created_at ASC
        `
      : sql`
          SELECT
            q.id::text,
            q.lesson_id::text,
            q.question,
            q.options,
            q.correct_option_index,
            q.explanation,
            q.question_order
          FROM public.lesson_quizzes q
          JOIN public.lessons l ON l.id = q.lesson_id
          WHERE l.teacher_id = ${ctx.userId}::uuid
          ORDER BY q.question_order ASC, q.created_at ASC
        `,
    isAdmin
      ? sql`
          SELECT
            q.id::text,
            q.lesson_id::text,
            l.title AS lesson_title,
            l.subject_id::text AS subject_id,
            q.student_id::text,
            COALESCE(NULLIF(sp.full_name, ''), 'Student') AS student_name,
            q.question_text,
            q.answer_text,
            COALESCE(NULLIF(ap.full_name, ''), ap.username) AS answered_by_name,
            q.answered_at::text,
            q.created_at::text
          FROM public.lesson_questions q
          JOIN public.lessons l ON l.id = q.lesson_id
          JOIN public.profiles sp ON sp.id = q.student_id
          LEFT JOIN public.profiles ap ON ap.id = q.answered_by
          ORDER BY (q.answer_text IS NULL) DESC, q.created_at DESC
          LIMIT 100
        `
      : sql`
          SELECT
            q.id::text,
            q.lesson_id::text,
            l.title AS lesson_title,
            l.subject_id::text AS subject_id,
            q.student_id::text,
            COALESCE(NULLIF(sp.full_name, ''), 'Student') AS student_name,
            q.question_text,
            q.answer_text,
            COALESCE(NULLIF(ap.full_name, ''), ap.username) AS answered_by_name,
            q.answered_at::text,
            q.created_at::text
          FROM public.lesson_questions q
          JOIN public.lessons l ON l.id = q.lesson_id
          JOIN public.profiles sp ON sp.id = q.student_id
          LEFT JOIN public.profiles ap ON ap.id = q.answered_by
          WHERE l.teacher_id = ${ctx.userId}::uuid
          ORDER BY (q.answer_text IS NULL) DESC, q.created_at DESC
          LIMIT 100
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
          occupiedLiveSlots={
            slotRows as {
              id: string;
              subject_id: string;
              title: string;
              scheduled_at: string;
              duration_minutes: number;
            }[]
          }
          enrollmentStats={enrollmentStats}
          initialQuizQuestions={
            (quizRows as Array<
              Omit<TeacherQuizQuestion, "options"> & { options: unknown }
            >).map((row) => ({
              ...row,
              options: Array.isArray(row.options)
                ? row.options.map((opt) => String(opt))
                : [],
            }))
          }
          initialStudentQuestions={questionRows as TeacherInboxQuestion[]}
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
