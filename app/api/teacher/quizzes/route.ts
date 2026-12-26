import { NextResponse, type NextRequest } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import { isValidUuid, normalizeSafeText } from "@/lib/validation";

export async function POST(request: NextRequest) {
  const auth = await requireApiRole(["teacher", "admin"], request);
  if ("error" in auth) return auth.error;

  let body: {
    lessonId?: unknown;
    question?: unknown;
    options?: unknown;
    correctOptionIndex?: unknown;
    explanation?: unknown;
    questionOrder?: unknown;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const cleanQuestion = normalizeSafeText(body.question, {
    minLen: 5,
    maxLen: 500,
  });

  if (!isValidUuid(body.lessonId) || !cleanQuestion) {
    return NextResponse.json(
      {
        error:
          "Valid lessonId and question prompt (5–500 characters) are required.",
      },
      { status: 400 }
    );
  }

  if (!Array.isArray(body.options) || body.options.length !== 4) {
    return NextResponse.json(
      { error: "Provide exactly 4 answer options (A–D)." },
      { status: 400 }
    );
  }

  const cleanOptions: string[] = [];
  for (const opt of body.options) {
    const cleaned = normalizeSafeText(opt, { minLen: 1, maxLen: 200 });
    if (!cleaned) {
      return NextResponse.json(
        { error: "All 4 answer options must be between 1 and 200 characters." },
        { status: 400 }
      );
    }
    cleanOptions.push(cleaned);
  }

  if (
    typeof body.correctOptionIndex !== "number" ||
    !Number.isInteger(body.correctOptionIndex) ||
    body.correctOptionIndex < 0 ||
    body.correctOptionIndex > 3
  ) {
    return NextResponse.json(
      { error: "correctOptionIndex must be 0, 1, 2, or 3." },
      { status: 400 }
    );
  }

  let explanation = "";
  if (body.explanation !== undefined) {
    if (typeof body.explanation !== "string") {
      return NextResponse.json(
        { error: "Explanation must be text." },
        { status: 400 }
      );
    }
    const cleanedExp = normalizeSafeText(body.explanation, { maxLen: 600 });
    if (cleanedExp === null) {
      return NextResponse.json(
        { error: "Explanation must be at most 600 characters." },
        { status: 400 }
      );
    }
    explanation = cleanedExp;
  }

  const questionOrder =
    typeof body.questionOrder === "number" &&
    Number.isInteger(body.questionOrder) &&
    body.questionOrder >= 1 &&
    body.questionOrder <= 50
      ? body.questionOrder
      : 1;

  await ensureSchemaReady();
  const sql = getSql();
  const isAdmin = auth.ctx.role === "admin";

  const ownedRows = isAdmin
    ? await sql`
        SELECT id::text FROM public.lessons WHERE id = ${body.lessonId}::uuid LIMIT 1
      `
    : await sql`
        SELECT id::text
        FROM public.lessons
        WHERE id = ${body.lessonId}::uuid
          AND teacher_id = ${auth.ctx.userId}::uuid
        LIMIT 1
      `;

  if (!ownedRows[0]) {
    return NextResponse.json(
      { error: "Lesson not found or permission denied." },
      { status: 404 }
    );
  }

  const countRows = (await sql`
    SELECT count(*)::int AS cnt
    FROM public.lesson_quizzes
    WHERE lesson_id = ${body.lessonId}::uuid
  `) as { cnt: number }[];

  if ((countRows[0]?.cnt ?? 0) >= 10) {
    return NextResponse.json(
      { error: "Maximum of 10 quick self-check MCQs per lesson reached." },
      { status: 400 }
    );
  }

  const rows = await sql`
    INSERT INTO public.lesson_quizzes (
      lesson_id,
      question,
      options,
      correct_option_index,
      explanation,
      question_order
    )
    VALUES (
      ${body.lessonId}::uuid,
      ${cleanQuestion},
      ${JSON.stringify(cleanOptions)}::jsonb,
      ${body.correctOptionIndex},
      ${explanation},
      ${questionOrder}
    )
    RETURNING
      id::text,
      lesson_id::text,
      question,
      options,
      correct_option_index,
      explanation,
      question_order
  `;

  return NextResponse.json({ quizQuestion: rows[0] }, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const auth = await requireApiRole(["teacher", "admin"], request);
  if ("error" in auth) return auth.error;

  const quizId = request.nextUrl.searchParams.get("id");
  if (!isValidUuid(quizId)) {
    return NextResponse.json(
      { error: "Valid quiz question id is required." },
      { status: 400 }
    );
  }

  await ensureSchemaReady();
  const sql = getSql();
  const isAdmin = auth.ctx.role === "admin";

  const deleted = isAdmin
    ? await sql`
        DELETE FROM public.lesson_quizzes
        WHERE id = ${quizId}::uuid
        RETURNING id::text
      `
    : await sql`
        DELETE FROM public.lesson_quizzes q
        USING public.lessons l
        WHERE q.id = ${quizId}::uuid
          AND q.lesson_id = l.id
          AND l.teacher_id = ${auth.ctx.userId}::uuid
        RETURNING q.id::text
      `;

  if (!deleted[0]) {
    return NextResponse.json(
      { error: "Quiz question not found or permission denied." },
      { status: 404 }
    );
  }

  return NextResponse.json({ deleted: true });
}
