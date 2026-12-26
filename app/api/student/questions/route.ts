import { NextResponse, type NextRequest } from "next/server";
import { verifyLessonAccess } from "@/lib/access";
import { requireApiRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import { checkRateLimit } from "@/lib/rate-limit";
import { isValidUuid, normalizeSafeText } from "@/lib/validation";

export async function GET(request: NextRequest) {
  const auth = await requireApiRole(["student", "teacher", "admin"]);
  if ("error" in auth) return auth.error;

  const lessonId = request.nextUrl.searchParams.get("lessonId");
  if (!isValidUuid(lessonId)) {
    return NextResponse.json(
      { error: "Valid lessonId is required." },
      { status: 400 }
    );
  }

  await ensureSchemaReady();
  const sql = getSql();

  const lesson = await verifyLessonAccess(
    sql,
    auth.ctx.userId,
    auth.ctx.role,
    lessonId
  );
  if (!lesson) {
    return NextResponse.json(
      { error: "Lesson not found or subscription required." },
      { status: 403 }
    );
  }

  const rows = await sql`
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
    WHERE q.lesson_id = ${lesson.id}::uuid
    ORDER BY q.created_at DESC
    LIMIT 100
  `;

  return NextResponse.json({ questions: rows });
}

export async function POST(request: NextRequest) {
  const auth = await requireApiRole(["student", "teacher", "admin"], request);
  if ("error" in auth) return auth.error;

  const rateLimit = checkRateLimit(`lesson-q:${auth.ctx.userId}`, 15, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many questions submitted. Please wait a moment." },
      {
        status: 429,
        headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
      }
    );
  }

  let body: { lessonId?: unknown; questionText?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const cleanQuestion = normalizeSafeText(body.questionText, {
    minLen: 8,
    maxLen: 1000,
  });

  if (!isValidUuid(body.lessonId) || !cleanQuestion) {
    return NextResponse.json(
      {
        error:
          "Valid lessonId and question text (8–1,000 characters) are required.",
      },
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

  const rows = await sql`
    INSERT INTO public.lesson_questions (lesson_id, student_id, question_text)
    VALUES (${lesson.id}::uuid, ${auth.ctx.userId}::uuid, ${cleanQuestion})
    RETURNING
      id::text,
      lesson_id::text,
      student_id::text,
      question_text,
      answer_text,
      answered_at::text,
      created_at::text
  `;

  const created = rows[0] as Record<string, unknown> | undefined;
  if (!created) {
    return NextResponse.json(
      { error: "Failed to post question." },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      question: {
        ...created,
        student_name: auth.ctx.profile.full_name || "Student",
        answered_by_name: null,
      },
    },
    { status: 201 }
  );
}

export async function DELETE(request: NextRequest) {
  const auth = await requireApiRole(["student", "teacher", "admin"], request);
  if ("error" in auth) return auth.error;

  const questionId = request.nextUrl.searchParams.get("id");
  if (!isValidUuid(questionId)) {
    return NextResponse.json(
      { error: "Valid question id is required." },
      { status: 400 }
    );
  }

  await ensureSchemaReady();
  const sql = getSql();

  const deleted =
    auth.ctx.role === "admin"
      ? await sql`
          DELETE FROM public.lesson_questions
          WHERE id = ${questionId}::uuid
          RETURNING id::text
        `
      : await sql`
          DELETE FROM public.lesson_questions
          WHERE id = ${questionId}::uuid
            AND student_id = ${auth.ctx.userId}::uuid
            AND answer_text IS NULL
          RETURNING id::text
        `;

  if (!deleted[0]) {
    return NextResponse.json(
      { error: "Question not found or cannot be deleted after being answered." },
      { status: 404 }
    );
  }

  return NextResponse.json({ deleted: true });
}
