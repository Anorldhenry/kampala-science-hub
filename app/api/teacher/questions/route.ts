import { NextResponse, type NextRequest } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import { isValidUuid, normalizeSafeText } from "@/lib/validation";

export async function PATCH(request: NextRequest) {
  const auth = await requireApiRole(["teacher", "admin"], request);
  if ("error" in auth) return auth.error;

  let body: { questionId?: unknown; answerText?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const cleanAnswer = normalizeSafeText(body.answerText, {
    minLen: 2,
    maxLen: 2000,
  });

  if (!isValidUuid(body.questionId) || !cleanAnswer) {
    return NextResponse.json(
      {
        error:
          "Valid questionId and answer text (2–2,000 characters) are required.",
      },
      { status: 400 }
    );
  }

  await ensureSchemaReady();
  const sql = getSql();
  const isAdmin = auth.ctx.role === "admin";

  const rows = isAdmin
    ? await sql`
        UPDATE public.lesson_questions
        SET
          answer_text = ${cleanAnswer},
          answered_by = ${auth.ctx.userId}::uuid,
          answered_at = now()
        WHERE id = ${body.questionId}::uuid
        RETURNING id::text, lesson_id::text, answer_text, answered_at::text
      `
    : await sql`
        UPDATE public.lesson_questions q
        SET
          answer_text = ${cleanAnswer},
          answered_by = ${auth.ctx.userId}::uuid,
          answered_at = now()
        FROM public.lessons l
        WHERE q.id = ${body.questionId}::uuid
          AND q.lesson_id = l.id
          AND l.teacher_id = ${auth.ctx.userId}::uuid
        RETURNING q.id::text, q.lesson_id::text, q.answer_text, q.answered_at::text
      `;

  if (!rows[0]) {
    return NextResponse.json(
      { error: "Question not found or permission denied." },
      { status: 404 }
    );
  }

  return NextResponse.json({ question: rows[0] });
}

export async function DELETE(request: NextRequest) {
  const auth = await requireApiRole(["teacher", "admin"], request);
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
  const isAdmin = auth.ctx.role === "admin";

  const deleted = isAdmin
    ? await sql`
        DELETE FROM public.lesson_questions
        WHERE id = ${questionId}::uuid
        RETURNING id::text
      `
    : await sql`
        DELETE FROM public.lesson_questions q
        USING public.lessons l
        WHERE q.id = ${questionId}::uuid
          AND q.lesson_id = l.id
          AND l.teacher_id = ${auth.ctx.userId}::uuid
        RETURNING q.id::text
      `;

  if (!deleted[0]) {
    return NextResponse.json(
      { error: "Question not found or permission denied." },
      { status: 404 }
    );
  }

  return NextResponse.json({ deleted: true });
}
