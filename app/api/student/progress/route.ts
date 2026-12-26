import { NextResponse, type NextRequest } from "next/server";
import { verifyLessonAccess } from "@/lib/access";
import { requireApiRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import { isValidUuid } from "@/lib/validation";

export async function POST(request: NextRequest) {
  const auth = await requireApiRole(["student", "teacher", "admin"], request);
  if ("error" in auth) return auth.error;

  let body: { lessonId?: unknown; completed?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!isValidUuid(body.lessonId) || typeof body.completed !== "boolean") {
    return NextResponse.json(
      { error: "Valid lessonId and boolean completed are required." },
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
    INSERT INTO public.lesson_progress (
      student_id,
      lesson_id,
      completed,
      completed_at
    )
    VALUES (
      ${auth.ctx.userId}::uuid,
      ${lesson.id}::uuid,
      ${body.completed},
      CASE WHEN ${body.completed} THEN now() ELSE NULL END
    )
    ON CONFLICT (student_id, lesson_id)
    DO UPDATE SET
      completed = excluded.completed,
      completed_at = excluded.completed_at
    RETURNING lesson_id::text, completed, completed_at::text
  `;

  return NextResponse.json({ progress: rows[0] });
}
