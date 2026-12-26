import { NextResponse, type NextRequest } from "next/server";
import { verifyLessonAccess } from "@/lib/access";
import { requireApiRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import { gradeLessonQuiz, type QuizAnswerKeyItem } from "@/lib/quiz";
import { checkRateLimit } from "@/lib/rate-limit";
import { isValidUuid } from "@/lib/validation";

export async function POST(request: NextRequest) {
  const auth = await requireApiRole(["student", "teacher", "admin"], request);
  if ("error" in auth) return auth.error;

  const rateLimit = checkRateLimit(`quiz-submit:${auth.ctx.userId}`, 20, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many quiz submissions. Please wait a moment." },
      {
        status: 429,
        headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
      }
    );
  }

  let body: { lessonId?: unknown; answers?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (
    !isValidUuid(body.lessonId) ||
    !body.answers ||
    typeof body.answers !== "object" ||
    Array.isArray(body.answers)
  ) {
    return NextResponse.json(
      { error: "Valid lessonId and answers object are required." },
      { status: 400 }
    );
  }

  await ensureSchemaReady();
  const sql = getSql();

  const lesson = await verifyLessonAccess(
    sql,
    auth.ctx.userId,
    auth.ctx.role,
    body.lessonId
  );

  if (!lesson) {
    return NextResponse.json(
      { error: "Lesson not found or active subject subscription required." },
      { status: 403 }
    );
  }

  const keyRows = (await sql`
    SELECT
      id::text,
      correct_option_index,
      explanation
    FROM public.lesson_quizzes
    WHERE lesson_id = ${lesson.id}::uuid
    ORDER BY question_order ASC, created_at ASC
  `) as QuizAnswerKeyItem[];

  if (keyRows.length === 0) {
    return NextResponse.json(
      { error: "No self-check quiz questions exist for this lesson yet." },
      { status: 404 }
    );
  }

  const graded = gradeLessonQuiz(
    keyRows,
    body.answers as Record<string, unknown>
  );

  await sql`
    INSERT INTO public.lesson_quiz_attempts (
      student_id,
      lesson_id,
      score,
      total_questions,
      answers
    )
    VALUES (
      ${auth.ctx.userId}::uuid,
      ${lesson.id}::uuid,
      ${graded.score},
      ${graded.totalQuestions},
      ${JSON.stringify(graded.results.map((r) => ({ questionId: r.questionId, selectedIndex: r.selectedIndex, isCorrect: r.isCorrect })))}::jsonb
    )
  `;

  return NextResponse.json(graded);
}
