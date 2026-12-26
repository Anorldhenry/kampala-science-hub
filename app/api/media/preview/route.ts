import { NextResponse, type NextRequest } from "next/server";
import { ensureSchemaReady, getSql, hasNeonConfig } from "@/lib/db";
import { streamStoredMediaResponse } from "@/lib/media-stream";
import { checkRateLimit } from "@/lib/rate-limit";
import { getTrustedClientIp, isValidUuid } from "@/lib/validation";

/**
 * Publicly streams or resolves ONLY lessons explicitly marked
 * `is_free_preview = true` AND `is_published = true`. Paid lessons remain
 * inaccessible without an active subscription.
 */
export async function GET(request: NextRequest) {
  const lessonId = request.nextUrl.searchParams.get("lessonId");
  const kind = request.nextUrl.searchParams.get("kind");
  const format = request.nextUrl.searchParams.get("format");

  if (!isValidUuid(lessonId) || (kind !== "video" && kind !== "pdf")) {
    return NextResponse.json(
      { error: "Valid lessonId and kind ('video' or 'pdf') are required." },
      { status: 400 }
    );
  }

  if (!hasNeonConfig()) {
    return NextResponse.json(
      { error: "Database configuration is missing." },
      { status: 503 }
    );
  }

  const ip = getTrustedClientIp(request);
  const rateLimit = checkRateLimit(`preview-media:${ip}`, 40, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many preview requests. Please wait a moment." },
      {
        status: 429,
        headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
      }
    );
  }

  await ensureSchemaReady();
  const sql = getSql();

  const rows = await sql`
    SELECT video_url, pdf_url
    FROM public.lessons
    WHERE id = ${lessonId}::uuid
      AND is_published = true
      AND is_free_preview = true
    LIMIT 1
  `;

  const lesson = rows[0] as
    | { video_url: string | null; pdf_url: string | null }
    | undefined;

  if (!lesson) {
    return NextResponse.json(
      { error: "Free sample preview not found for this lesson." },
      { status: 404 }
    );
  }

  const objectPath = kind === "video" ? lesson.video_url : lesson.pdf_url;
  if (!objectPath) {
    return NextResponse.json(
      { error: `No ${kind} sample found for this lesson.` },
      { status: 404 }
    );
  }

  if (format === "json") {
    return NextResponse.json({
      url: objectPath.startsWith("https://")
        ? objectPath
        : `/api/media/preview?lessonId=${encodeURIComponent(lessonId)}&kind=${kind}`,
    });
  }

  if (objectPath.startsWith("https://")) {
    return NextResponse.redirect(objectPath, { status: 302 });
  }

  return streamStoredMediaResponse(
    objectPath,
    kind,
    request.headers.get("range"),
    "public, max-age=300"
  );
}
