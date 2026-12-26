import { NextResponse, type NextRequest } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import { signMediaAccessToken } from "@/lib/media-storage";
import { checkRateLimit } from "@/lib/rate-limit";
import { isValidUuid } from "@/lib/validation";

export async function GET(request: NextRequest) {
  const auth = await requireApiRole(["student", "teacher", "admin"]);
  if ("error" in auth) return auth.error;

  const lessonId = request.nextUrl.searchParams.get("lessonId");
  const kind = request.nextUrl.searchParams.get("kind");

  if (!isValidUuid(lessonId) || (kind !== "video" && kind !== "pdf")) {
    return NextResponse.json(
      { error: "Valid lessonId and kind ('video' or 'pdf') are required." },
      { status: 400 }
    );
  }

  const rateLimit = checkRateLimit(`media-sign:${auth.ctx.userId}`, 30, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many media requests." },
      {
        status: 429,
        headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
      }
    );
  }

  await ensureSchemaReady();
  const sql = getSql();
  const isStaff =
    auth.ctx.role === "teacher" || auth.ctx.role === "admin";

  const rows = isStaff
    ? await sql`
        SELECT id::text, video_url, pdf_url
        FROM public.lessons
        WHERE id = ${lessonId}::uuid
        LIMIT 1
      `
    : await sql`
        SELECT l.id::text, l.video_url, l.pdf_url
        FROM public.lessons l
        WHERE l.id = ${lessonId}::uuid
          AND l.is_published = true
          AND EXISTS (
            SELECT 1
            FROM public.subscriptions s
            JOIN public.holiday_periods hp ON hp.id = s.holiday_period_id
            WHERE s.student_id = ${auth.ctx.userId}::uuid
              AND s.subject_id = l.subject_id
              AND s.status = 'active'
              AND hp.is_active = true
          )
        LIMIT 1
      `;

  const lesson = rows[0] as
    | { id: string; video_url: string | null; pdf_url: string | null }
    | undefined;

  if (!lesson) {
    return NextResponse.json(
      { error: "Lesson not found or subscription required." },
      { status: 403 }
    );
  }

  const objectPath = kind === "video" ? lesson.video_url : lesson.pdf_url;
  if (!objectPath) {
    return NextResponse.json(
      { error: `No ${kind} attachment found for this lesson.` },
      { status: 404 }
    );
  }

  if (objectPath.startsWith("https://")) {
    return NextResponse.json({ signedUrl: objectPath });
  }

  const token = await signMediaAccessToken({
    userId: auth.ctx.userId,
    lessonId: lesson.id,
    kind,
    ttlSeconds: 3600,
  });

  return NextResponse.json({
    signedUrl: `/api/media/file?token=${encodeURIComponent(token)}`,
  });
}
