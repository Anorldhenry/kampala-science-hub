import { NextResponse, type NextRequest } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import { deleteStoredMedia, isValidStoredMediaRef } from "@/lib/media-storage";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  const auth = await requireApiRole(["teacher", "admin"]);
  if ("error" in auth) return auth.error;

  let body: {
    subjectId?: unknown;
    title?: unknown;
    description?: unknown;
    topicOrder?: unknown;
    videoPath?: unknown;
    pdfPath?: unknown;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (
    typeof body.subjectId !== "string" ||
    !UUID_REGEX.test(body.subjectId) ||
    typeof body.title !== "string" ||
    !body.title.trim()
  ) {
    return NextResponse.json(
      { error: "Valid subjectId and lesson title are required." },
      { status: 400 }
    );
  }

  const topicOrder =
    typeof body.topicOrder === "number" &&
    Number.isInteger(body.topicOrder) &&
    body.topicOrder > 0
      ? body.topicOrder
      : 1;

  const videoUrl =
    typeof body.videoPath === "string" && body.videoPath.trim()
      ? body.videoPath.trim()
      : null;
  const pdfUrl =
    typeof body.pdfPath === "string" && body.pdfPath.trim()
      ? body.pdfPath.trim()
      : null;

  if (!videoUrl && !pdfUrl) {
    return NextResponse.json(
      { error: "Upload at least a video lesson or a PDF study note (or provide an HTTPS link)." },
      { status: 400 }
    );
  }

  if (videoUrl && !isValidStoredMediaRef(videoUrl)) {
    return NextResponse.json(
      { error: "Video URL must be a valid https:// link or uploaded file reference." },
      { status: 400 }
    );
  }

  if (pdfUrl && !isValidStoredMediaRef(pdfUrl)) {
    return NextResponse.json(
      { error: "PDF URL must be a valid https:// link or uploaded file reference." },
      { status: 400 }
    );
  }

  await ensureSchemaReady();
  const sql = getSql();
  const description =
    typeof body.description === "string" ? body.description.trim() : "";

  try {
    const rows = await sql`
      INSERT INTO public.lessons (
        subject_id,
        teacher_id,
        title,
        description,
        video_url,
        pdf_url,
        topic_order,
        is_published
      )
      VALUES (
        ${body.subjectId}::uuid,
        ${auth.ctx.userId}::uuid,
        ${body.title.trim()},
        ${description},
        ${videoUrl},
        ${pdfUrl},
        ${topicOrder},
        true
      )
      RETURNING
        id::text,
        subject_id::text,
        teacher_id::text,
        title,
        description,
        video_url,
        pdf_url,
        topic_order,
        is_published,
        created_at::text,
        updated_at::text
    `;

    const lesson = rows[0];
    if (!lesson) {
      return NextResponse.json(
        { error: "Failed to save lesson." },
        { status: 400 }
      );
    }

    return NextResponse.json({ lesson }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save lesson." },
      { status: 400 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await requireApiRole(["teacher", "admin"]);
  if ("error" in auth) return auth.error;

  const lessonId = request.nextUrl.searchParams.get("id");
  if (!lessonId || !UUID_REGEX.test(lessonId)) {
    return NextResponse.json(
      { error: "Valid lesson id is required." },
      { status: 400 }
    );
  }

  await ensureSchemaReady();
  const sql = getSql();

  const deletedRows =
    auth.ctx.role === "admin"
      ? await sql`
          DELETE FROM public.lessons
          WHERE id = ${lessonId}::uuid
          RETURNING video_url, pdf_url
        `
      : await sql`
          DELETE FROM public.lessons
          WHERE id = ${lessonId}::uuid
            AND teacher_id = ${auth.ctx.userId}::uuid
          RETURNING video_url, pdf_url
        `;

  const deleted = deletedRows[0] as
    | { video_url: string | null; pdf_url: string | null }
    | undefined;

  if (!deleted) {
    return NextResponse.json(
      { error: "Lesson not found or you do not have permission to delete it." },
      { status: 404 }
    );
  }

  await Promise.all([
    deleteStoredMedia(deleted.video_url),
    deleteStoredMedia(deleted.pdf_url),
  ]);

  return NextResponse.json({ deleted: true });
}
