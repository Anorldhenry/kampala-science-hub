import { Suspense } from "react";
import { PortalHeader } from "@/components/PortalHeader";
import { StudentDashboardClient } from "@/components/StudentDashboardClient";
import { requireRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import { resolveStoredMediaSizeBytes } from "@/lib/media-storage";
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
import { DEFAULT_HOLIDAY_PERIOD, DEFAULT_SUBJECTS } from "@/lib/subjects";
import type {
  HolidayPeriod,
  Lesson,
  LessonQuestion,
  LiveSession,
  QuizAttemptSummary,
  StudentQuizQuestion,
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

async function DashboardContent({
  searchParams,
}: {
  searchParams: Promise<{ tx_ref?: string }>;
}) {
  const [ctx, params] = await Promise.all([
    requireRole(["student", "teacher", "admin"], "/dashboard"),
    searchParams,
  ]);
  await ensureSchemaReady();
  const sql = getSql();
  const cutoffIso = getUpcomingSessionCutoffIso();

  const rawTxRef = params.tx_ref?.trim();
  const highlightedTxRef =
    rawTxRef && rawTxRef.length <= 80 && /^[A-Za-z0-9-]+$/.test(rawTxRef)
      ? rawTxRef
      : null;

  // If returning from a Flutterwave redirect (?tx_ref=...), try settling pending tx immediately
  if (highlightedTxRef && getFlutterwaveSecretKey()) {
    try {
      const pendingRows = await sql`
        SELECT
          id::text,
          student_id::text,
          holiday_period_id::text,
          tx_ref,
          flw_tx_id,
          amount_ugx,
          subject_ids::text[] AS subject_ids,
          status
        FROM public.transactions
        WHERE tx_ref = ${highlightedTxRef}
          AND student_id = ${ctx.userId}::uuid
          AND status = 'pending'
        LIMIT 1
      `;
      const pendingTx = pendingRows[0] as
        | {
            id: string;
            student_id: string;
            holiday_period_id: string;
            tx_ref: string;
            flw_tx_id: string | null;
            amount_ugx: number;
            subject_ids: string[];
            status: string;
          }
        | undefined;

      if (pendingTx) {
        const verification = pendingTx.flw_tx_id
          ? await verifyFlutterwaveTransaction(pendingTx.flw_tx_id)
          : await verifyFlutterwaveTransactionByRef(pendingTx.tx_ref);
        const outcome = evaluateFlutterwaveVerification(
          verification,
          pendingTx
        );
        if (outcome === "successful") {
          const verifiedId = String(
            verification.data?.id ?? pendingTx.flw_tx_id ?? ""
          );
          if (verifiedId) {
            await settleSuccessfulTransaction(sql, {
              txId: pendingTx.id,
              studentId: pendingTx.student_id,
              holidayPeriodId: pendingTx.holiday_period_id,
              subjectIds: pendingTx.subject_ids,
              verifiedFlwTxId: verifiedId,
            });
          }
        } else if (outcome === "failed") {
          await markTransactionFailed(sql, {
            txId: pendingTx.id,
            flwTxId: verification.data?.id
              ? String(verification.data.id)
              : pendingTx.flw_tx_id,
          });
        }
      }
    } catch {
      // Non-fatal: dashboard continues loading and shows manual Verify Status button
    }
  }

  const [periodRows, subjectRows, transactionRows] = await Promise.all([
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
          class_level,
          unit_name,
          is_free_preview,
          video_url,
          video_size_bytes::double precision AS video_size_bytes,
          pdf_url,
          pdf_size_bytes::double precision AS pdf_size_bytes,
          topic_order,
          is_published,
          created_at::text,
          updated_at::text
        FROM public.lessons
        WHERE is_published = true
        ORDER BY topic_order ASC, created_at ASC
      `,
      sql`
        SELECT
          id::text,
          subject_id::text,
          teacher_id::text,
          holiday_period_id::text,
          title,
          class_level,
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
          class_level,
          unit_name,
          is_free_preview,
          video_url,
          video_size_bytes::double precision AS video_size_bytes,
          pdf_url,
          pdf_size_bytes::double precision AS pdf_size_bytes,
          topic_order,
          is_published,
          created_at::text,
          updated_at::text
        FROM public.lessons
        WHERE is_published = true
          AND subject_id = ANY(${subscribedSubjectIds}::uuid[])
        ORDER BY topic_order ASC, created_at ASC
      `,
      sql`
        SELECT
          id::text,
          subject_id::text,
          teacher_id::text,
          holiday_period_id::text,
          title,
          class_level,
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

  if (lessons.length > 0) {
    lessons = await Promise.all(
      lessons.map(async (lesson) => {
        if (
          (lesson.video_url && lesson.video_size_bytes == null) ||
          (lesson.pdf_url && lesson.pdf_size_bytes == null)
        ) {
          const [videoSize, pdfSize] = await Promise.all([
            lesson.video_size_bytes == null
              ? resolveStoredMediaSizeBytes(lesson.video_url)
              : Promise.resolve(lesson.video_size_bytes),
            lesson.pdf_size_bytes == null
              ? resolveStoredMediaSizeBytes(lesson.pdf_url)
              : Promise.resolve(lesson.pdf_size_bytes),
          ]);
          return {
            ...lesson,
            video_size_bytes: videoSize,
            pdf_size_bytes: pdfSize,
          };
        }
        return lesson;
      })
    );
  }

  let completedLessonIds: string[] = [];
  let quizQuestions: StudentQuizQuestion[] = [];
  let quizAttempts: QuizAttemptSummary[] = [];
  let lessonQuestions: LessonQuestion[] = [];

  if (lessons.length > 0) {
    const lessonIds = lessons.map((l) => l.id);
    const [progressRows, quizRows, attemptRows, questionRows] =
      await Promise.all([
        sql`
          SELECT lesson_id::text
          FROM public.lesson_progress
          WHERE student_id = ${ctx.userId}::uuid
            AND completed = true
            AND lesson_id = ANY(${lessonIds}::uuid[])
        `,
        sql`
          SELECT
            id::text,
            lesson_id::text,
            question,
            options,
            question_order
          FROM public.lesson_quizzes
          WHERE lesson_id = ANY(${lessonIds}::uuid[])
          ORDER BY question_order ASC, created_at ASC
        `,
        sql`
          SELECT DISTINCT ON (lesson_id)
            lesson_id::text,
            score,
            total_questions,
            created_at::text
          FROM public.lesson_quiz_attempts
          WHERE student_id = ${ctx.userId}::uuid
            AND lesson_id = ANY(${lessonIds}::uuid[])
          ORDER BY lesson_id, created_at DESC
        `,
        sql`
          SELECT
            q.id::text,
            q.lesson_id::text,
            q.student_id::text,
            COALESCE(NULLIF(sp.full_name, ''), 'Student') AS student_name,
            q.question_text,
            q.answer_text,
            COALESCE(NULLIF(ap.full_name, ''), ap.username) AS answered_by_name,
            q.answered_at::text,
            q.created_at::text
          FROM public.lesson_questions q
          JOIN public.profiles sp ON sp.id = q.student_id
          LEFT JOIN public.profiles ap ON ap.id = q.answered_by
          WHERE q.lesson_id = ANY(${lessonIds}::uuid[])
          ORDER BY q.created_at DESC
          LIMIT 250
        `,
      ]);

    completedLessonIds = (progressRows as { lesson_id: string }[]).map(
      (r) => r.lesson_id
    );
    quizQuestions = (
      quizRows as {
        id: string;
        lesson_id: string;
        question: string;
        options: string[] | string;
        question_order: number;
      }[]
    ).map((q) => ({
      id: q.id,
      lesson_id: q.lesson_id,
      question: q.question,
      options: Array.isArray(q.options) ? q.options : [],
      question_order: q.question_order,
    }));
    quizAttempts = attemptRows as QuizAttemptSummary[];
    lessonQuestions = questionRows as LessonQuestion[];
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
          currentUserId={ctx.userId}
          studentName={ctx.profile.full_name || ctx.email}
          holidayPeriod={activePeriod}
          daysRemaining={computeDaysRemaining(activePeriod.end_date)}
          subjects={activeSubjects}
          subscribedSubjectIds={
            isStaff ? activeSubjects.map((s) => s.id) : subscribedSubjectIds
          }
          lessons={lessons}
          liveSessions={liveSessions}
          transactions={transactionRows as Transaction[]}
          initialCompletedLessonIds={completedLessonIds}
          quizQuestions={quizQuestions}
          initialQuizAttempts={quizAttempts}
          initialLessonQuestions={lessonQuestions}
          highlightedTxRef={highlightedTxRef}
        />
      </main>
    </div>
  );
}

export default function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ tx_ref?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F8FAFC] p-8">
          <div className="mx-auto h-40 max-w-6xl animate-pulse rounded-2xl bg-slate-200" />
        </div>
      }
    >
      <DashboardContent searchParams={searchParams} />
    </Suspense>
  );
}
