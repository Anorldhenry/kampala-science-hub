import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import { verifyMediaAccessToken } from "@/lib/media-storage";
import { streamStoredMediaResponse } from "@/lib/media-stream";
import { isValidUuid } from "@/lib/validation";

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token");
  if (!token) {
    return NextResponse.json({ error: "Missing media token." }, { status: 400 });
  }

  const payload = await verifyMediaAccessToken(token);
  if (!payload || !isValidUuid(payload.lessonId) || !isValidUuid(payload.userId)) {
    return NextResponse.json(
      { error: "Invalid or expired media token." },
      { status: 403 }
    );
  }

  const sessionUser = await getSessionUser();
  if (!sessionUser || sessionUser.userId !== payload.userId) {
    return NextResponse.json(
      { error: "Authentication required to access this media file." },
      { status: 401 }
    );
  }

  await ensureSchemaReady();
  const sql = getSql();
  const isStaff =
    sessionUser.role === "teacher" || sessionUser.role === "admin";

  const rows = isStaff
    ? await sql`
        SELECT video_url, pdf_url
        FROM public.lessons
        WHERE id = ${payload.lessonId}::uuid
        LIMIT 1
      `
    : await sql`
        SELECT l.video_url, l.pdf_url
        FROM public.lessons l
        WHERE l.id = ${payload.lessonId}::uuid
          AND l.is_published = true
          AND EXISTS (
            SELECT 1
            FROM public.subscriptions s
            JOIN public.holiday_periods hp ON hp.id = s.holiday_period_id
            WHERE s.student_id = ${sessionUser.userId}::uuid
              AND s.subject_id = l.subject_id
              AND s.status = 'active'
              AND hp.is_active = true
          )
        LIMIT 1
      `;

  const lesson = rows[0] as
    | { video_url: string | null; pdf_url: string | null }
    | undefined;
  const objectPath =
    payload.kind === "video" ? lesson?.video_url : lesson?.pdf_url;

  if (!objectPath) {
    return NextResponse.json({ error: "Media file not found." }, { status: 404 });
  }

  return streamStoredMediaResponse(
    objectPath,
    payload.kind,
    request.headers.get("range")
  );
}
