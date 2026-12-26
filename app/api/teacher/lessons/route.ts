import { revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import {
  deleteStoredMedia,
  isValidStoredMediaRef,
  resolveStoredMediaSizeBytes,
} from "@/lib/media-storage";
import {
  isValidUuid,
  normalizeSafeText,
  parseClassLevel,
} from "@/lib/validation";

const MAX_VIDEO_SIZE_BYTES = 500 * 1024 * 1024;
const MAX_PDF_SIZE_BYTES = 50 * 1024 * 1024;

function parseOptionalSizeBytes(
  value: unknown,
  maxBytes: number
): number | null {
  if (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value > 0 &&
    value <= maxBytes
  ) {
    return value;
  }
  return null;
}

export async function POST(request: NextRequest) {
  const auth = await requireApiRole(["teacher", "admin"], request);
  if ("error" in auth) return auth.error;

  let body: {
    subjectId?: unknown;
    title?: unknown;
    description?: unknown;
    classLevel?: unknown;
    unitName?: unknown;
    isFreePreview?: unknown;
    isPublished?: unknown;
    topicOrder?: unknown;
    videoPath?: unknown;
    pdfPath?: unknown;
    videoSizeBytes?: unknown;
    pdfSizeBytes?: unknown;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const cleanTitle = normalizeSafeText(body.title, { minLen: 2, maxLen: 160 });

  if (!isValidUuid(body.subjectId) || !cleanTitle) {
    return NextResponse.json(
      { error: "Valid subjectId and lesson title (2–160 characters) are required." },
      { status: 400 }
    );
  }

  const topicOrder =
    typeof body.topicOrder === "number" &&
    Number.isInteger(body.topicOrder) &&
    body.topicOrder > 0 &&
    body.topicOrder <= 500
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

  if (body.isPublished !== undefined && typeof body.isPublished !== "boolean") {
    return NextResponse.json(
      { error: "isPublished must be a boolean." },
      { status: 400 }
    );
  }
  const isPublished = body.isPublished !== false;

  if (isPublished && !videoUrl && !pdfUrl) {
    return NextResponse.json(
      {
        error:
          "Upload at least a video lesson or a PDF study note (or save as Draft first).",
      },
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

  if (
    body.description !== undefined &&
    typeof body.description !== "string"
  ) {
    return NextResponse.json(
      { error: "Lesson description must be text." },
      { status: 400 }
    );
  }

  const description =
    body.description === undefined
      ? ""
      : normalizeSafeText(body.description, { maxLen: 2000 });
  if (description === null) {
    return NextResponse.json(
      { error: "Lesson description must be at most 2,000 characters." },
      { status: 400 }
    );
  }

  let classLevel = "A-Level";
  if (body.classLevel !== undefined) {
    const parsed = parseClassLevel(body.classLevel);
    if (!parsed) {
      return NextResponse.json(
        { error: "Class level must be 'A-Level', 'S.5', or 'S.6'." },
        { status: 400 }
      );
    }
    classLevel = parsed;
  }

  let unitName = "Core A-Level Syllabus";
  if (body.unitName !== undefined) {
    if (typeof body.unitName !== "string") {
      return NextResponse.json(
        { error: "Unit/topic group name must be text." },
        { status: 400 }
      );
    }
    if (body.unitName.trim()) {
      const cleanedUnit = normalizeSafeText(body.unitName, {
        minLen: 2,
        maxLen: 120,
      });
      if (!cleanedUnit) {
        return NextResponse.json(
          { error: "Unit/topic group name must be 2–120 characters." },
          { status: 400 }
        );
      }
      unitName = cleanedUnit;
    }
  }

  const isFreePreview = body.isFreePreview === true;

  await ensureSchemaReady();
  const sql = getSql();

  const [resolvedVideoSize, resolvedPdfSize] = await Promise.all([
    videoUrl
      ? (await resolveStoredMediaSizeBytes(videoUrl)) ??
        parseOptionalSizeBytes(body.videoSizeBytes, MAX_VIDEO_SIZE_BYTES)
      : Promise.resolve(null),
    pdfUrl
      ? (await resolveStoredMediaSizeBytes(pdfUrl)) ??
        parseOptionalSizeBytes(body.pdfSizeBytes, MAX_PDF_SIZE_BYTES)
      : Promise.resolve(null),
  ]);

  try {
    const rows = await sql`
      INSERT INTO public.lessons (
        subject_id,
        teacher_id,
        title,
        description,
        class_level,
        unit_name,
        is_free_preview,
        video_url,
        video_size_bytes,
        pdf_url,
        pdf_size_bytes,
        topic_order,
        is_published
      )
      VALUES (
        ${body.subjectId}::uuid,
        ${auth.ctx.userId}::uuid,
        ${cleanTitle},
        ${description},
        ${classLevel},
        ${unitName},
        ${isFreePreview},
        ${videoUrl},
        ${resolvedVideoSize},
        ${pdfUrl},
        ${resolvedPdfSize},
        ${topicOrder},
        ${isPublished}
      )
      RETURNING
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
    `;

    const lesson = rows[0];
    if (!lesson) {
      return NextResponse.json(
        { error: "Failed to save lesson." },
        { status: 400 }
      );
    }

    revalidateTag("catalog", { expire: 0 });
    return NextResponse.json({ lesson }, { status: 201 });
  } catch (err) {
    console.error("Lesson create error:", err);
    return NextResponse.json(
      { error: "Failed to save lesson. Verify the selected subject exists." },
      { status: 400 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const auth = await requireApiRole(["teacher", "admin"], request);
  if ("error" in auth) return auth.error;

  let body: {
    id?: unknown;
    subjectId?: unknown;
    title?: unknown;
    description?: unknown;
    classLevel?: unknown;
    unitName?: unknown;
    isFreePreview?: unknown;
    topicOrder?: unknown;
    videoPath?: unknown;
    pdfPath?: unknown;
    videoSizeBytes?: unknown;
    pdfSizeBytes?: unknown;
    isPublished?: unknown;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!isValidUuid(body.id)) {
    return NextResponse.json(
      { error: "Valid lesson id is required." },
      { status: 400 }
    );
  }

  let nextSubjectId: string | null = null;
  if (body.subjectId !== undefined) {
    if (!isValidUuid(body.subjectId)) {
      return NextResponse.json(
        { error: "Valid subjectId is required." },
        { status: 400 }
      );
    }
    nextSubjectId = body.subjectId;
  }

  let nextTitle: string | null = null;
  if (body.title !== undefined) {
    nextTitle = normalizeSafeText(body.title, { minLen: 2, maxLen: 160 });
    if (!nextTitle) {
      return NextResponse.json(
        { error: "Lesson title must be between 2 and 160 characters." },
        { status: 400 }
      );
    }
  }

  let nextDescription: string | null = null;
  if (body.description !== undefined) {
    if (typeof body.description !== "string") {
      return NextResponse.json(
        { error: "Lesson description must be text." },
        { status: 400 }
      );
    }
    nextDescription = normalizeSafeText(body.description, { maxLen: 2000 });
    if (nextDescription === null) {
      return NextResponse.json(
        { error: "Lesson description must be at most 2,000 characters." },
        { status: 400 }
      );
    }
  }

  let nextTopicOrder: number | null = null;
  if (body.topicOrder !== undefined) {
    if (
      typeof body.topicOrder !== "number" ||
      !Number.isInteger(body.topicOrder) ||
      body.topicOrder < 1 ||
      body.topicOrder > 500
    ) {
      return NextResponse.json(
        { error: "Topic order must be a whole number between 1 and 500." },
        { status: 400 }
      );
    }
    nextTopicOrder = body.topicOrder;
  }

  let hasVideoUpdate = false;
  let nextVideoUrl: string | null = null;
  if (body.videoPath !== undefined) {
    hasVideoUpdate = true;
    if (body.videoPath === null || (typeof body.videoPath === "string" && !body.videoPath.trim())) {
      nextVideoUrl = null;
    } else if (typeof body.videoPath === "string") {
      const trimmed = body.videoPath.trim();
      if (!isValidStoredMediaRef(trimmed)) {
        return NextResponse.json(
          { error: "Video URL must be a valid https:// link or uploaded file reference." },
          { status: 400 }
        );
      }
      nextVideoUrl = trimmed;
    } else {
      return NextResponse.json(
        { error: "Invalid videoPath value." },
        { status: 400 }
      );
    }
  }

  let hasPdfUpdate = false;
  let nextPdfUrl: string | null = null;
  if (body.pdfPath !== undefined) {
    hasPdfUpdate = true;
    if (body.pdfPath === null || (typeof body.pdfPath === "string" && !body.pdfPath.trim())) {
      nextPdfUrl = null;
    } else if (typeof body.pdfPath === "string") {
      const trimmed = body.pdfPath.trim();
      if (!isValidStoredMediaRef(trimmed)) {
        return NextResponse.json(
          { error: "PDF URL must be a valid https:// link or uploaded file reference." },
          { status: 400 }
        );
      }
      nextPdfUrl = trimmed;
    } else {
      return NextResponse.json(
        { error: "Invalid pdfPath value." },
        { status: 400 }
      );
    }
  }

  let nextClassLevel: string | null = null;
  if (body.classLevel !== undefined) {
    const parsed = parseClassLevel(body.classLevel);
    if (!parsed) {
      return NextResponse.json(
        { error: "Class level must be 'A-Level', 'S.5', or 'S.6'." },
        { status: 400 }
      );
    }
    nextClassLevel = parsed;
  }

  let nextUnitName: string | null = null;
  if (body.unitName !== undefined) {
    if (typeof body.unitName !== "string") {
      return NextResponse.json(
        { error: "Unit/topic group name must be text." },
        { status: 400 }
      );
    }
    if (!body.unitName.trim()) {
      nextUnitName = "Core A-Level Syllabus";
    } else {
      const cleanedUnit = normalizeSafeText(body.unitName, {
        minLen: 2,
        maxLen: 120,
      });
      if (!cleanedUnit) {
        return NextResponse.json(
          { error: "Unit/topic group name must be 2–120 characters." },
          { status: 400 }
        );
      }
      nextUnitName = cleanedUnit;
    }
  }

  let nextFreePreview: boolean | null = null;
  if (body.isFreePreview !== undefined) {
    if (typeof body.isFreePreview !== "boolean") {
      return NextResponse.json(
        { error: "isFreePreview must be a boolean." },
        { status: 400 }
      );
    }
    nextFreePreview = body.isFreePreview;
  }

  let nextPublished: boolean | null = null;
  if (body.isPublished !== undefined) {
    if (typeof body.isPublished !== "boolean") {
      return NextResponse.json(
        { error: "isPublished must be a boolean." },
        { status: 400 }
      );
    }
    nextPublished = body.isPublished;
  }

  if (
    nextSubjectId === null &&
    nextTitle === null &&
    nextDescription === null &&
    nextClassLevel === null &&
    nextUnitName === null &&
    nextFreePreview === null &&
    nextTopicOrder === null &&
    !hasVideoUpdate &&
    !hasPdfUpdate &&
    nextPublished === null
  ) {
    return NextResponse.json(
      { error: "Provide at least one field to update." },
      { status: 400 }
    );
  }

  await ensureSchemaReady();
  const sql = getSql();

  const existingRows =
    auth.ctx.role === "admin"
      ? await sql`
          SELECT
            id::text,
            subject_id::text,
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
            is_published
          FROM public.lessons
          WHERE id = ${body.id}::uuid
          LIMIT 1
        `
      : await sql`
          SELECT
            id::text,
            subject_id::text,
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
            is_published
          FROM public.lessons
          WHERE id = ${body.id}::uuid
            AND teacher_id = ${auth.ctx.userId}::uuid
          LIMIT 1
        `;

  const existing = existingRows[0] as
    | {
        id: string;
        subject_id: string;
        title: string;
        description: string;
        class_level: string;
        unit_name: string;
        is_free_preview: boolean;
        video_url: string | null;
        video_size_bytes: number | null;
        pdf_url: string | null;
        pdf_size_bytes: number | null;
        topic_order: number;
        is_published: boolean;
      }
    | undefined;

  if (!existing) {
    return NextResponse.json(
      { error: "Lesson not found or you do not have permission to edit it." },
      { status: 404 }
    );
  }

  const finalSubjectId = nextSubjectId ?? existing.subject_id;
  const finalTitle = nextTitle ?? existing.title;
  const finalDescription = nextDescription ?? existing.description;
  const finalClassLevel = nextClassLevel ?? existing.class_level;
  const finalUnitName = nextUnitName ?? existing.unit_name;
  const finalFreePreview = nextFreePreview ?? existing.is_free_preview;
  const finalTopicOrder = nextTopicOrder ?? existing.topic_order;
  const finalVideoUrl = hasVideoUpdate ? nextVideoUrl : existing.video_url;
  const finalPdfUrl = hasPdfUpdate ? nextPdfUrl : existing.pdf_url;
  const finalPublished = nextPublished ?? existing.is_published;

  let finalVideoSizeBytes =
    finalVideoUrl === null
      ? null
      : finalVideoUrl === existing.video_url
        ? existing.video_size_bytes
        : parseOptionalSizeBytes(body.videoSizeBytes, MAX_VIDEO_SIZE_BYTES);
  if (finalVideoUrl && finalVideoSizeBytes === null) {
    finalVideoSizeBytes = await resolveStoredMediaSizeBytes(finalVideoUrl);
  }

  let finalPdfSizeBytes =
    finalPdfUrl === null
      ? null
      : finalPdfUrl === existing.pdf_url
        ? existing.pdf_size_bytes
        : parseOptionalSizeBytes(body.pdfSizeBytes, MAX_PDF_SIZE_BYTES);
  if (finalPdfUrl && finalPdfSizeBytes === null) {
    finalPdfSizeBytes = await resolveStoredMediaSizeBytes(finalPdfUrl);
  }

  if (finalPublished && !finalVideoUrl && !finalPdfUrl) {
    return NextResponse.json(
      {
        error:
          "A published lesson must have at least a video lesson or a PDF study note (save as Draft instead).",
      },
      { status: 400 }
    );
  }

  try {
    const updatedRows =
      auth.ctx.role === "admin"
        ? await sql`
            UPDATE public.lessons
            SET
              subject_id = ${finalSubjectId}::uuid,
              title = ${finalTitle},
              description = ${finalDescription},
              class_level = ${finalClassLevel},
              unit_name = ${finalUnitName},
              is_free_preview = ${finalFreePreview},
              video_url = ${finalVideoUrl},
              video_size_bytes = ${finalVideoSizeBytes},
              pdf_url = ${finalPdfUrl},
              pdf_size_bytes = ${finalPdfSizeBytes},
              topic_order = ${finalTopicOrder},
              is_published = ${finalPublished}
            WHERE id = ${existing.id}::uuid
            RETURNING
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
          `
        : await sql`
            UPDATE public.lessons
            SET
              subject_id = ${finalSubjectId}::uuid,
              title = ${finalTitle},
              description = ${finalDescription},
              class_level = ${finalClassLevel},
              unit_name = ${finalUnitName},
              is_free_preview = ${finalFreePreview},
              video_url = ${finalVideoUrl},
              video_size_bytes = ${finalVideoSizeBytes},
              pdf_url = ${finalPdfUrl},
              pdf_size_bytes = ${finalPdfSizeBytes},
              topic_order = ${finalTopicOrder},
              is_published = ${finalPublished}
            WHERE id = ${existing.id}::uuid
              AND teacher_id = ${auth.ctx.userId}::uuid
            RETURNING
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
          `;

    const updated = updatedRows[0];
    if (!updated) {
      return NextResponse.json(
        { error: "Lesson not found or permission denied." },
        { status: 404 }
      );
    }

    const cleanupJobs: Promise<void>[] = [];
    if (existing.video_url && existing.video_url !== finalVideoUrl) {
      cleanupJobs.push(deleteStoredMedia(existing.video_url));
    }
    if (existing.pdf_url && existing.pdf_url !== finalPdfUrl) {
      cleanupJobs.push(deleteStoredMedia(existing.pdf_url));
    }
    if (cleanupJobs.length > 0) {
      await Promise.all(cleanupJobs);
    }

    revalidateTag("catalog", { expire: 0 });
    return NextResponse.json({ lesson: updated });
  } catch (err) {
    console.error("Lesson update error:", err);
    return NextResponse.json(
      { error: "Failed to update lesson. Verify the selected subject exists." },
      { status: 400 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await requireApiRole(["teacher", "admin"], request);
  if ("error" in auth) return auth.error;

  const lessonId = request.nextUrl.searchParams.get("id");
  if (!isValidUuid(lessonId)) {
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

  revalidateTag("catalog", { expire: 0 });
  return NextResponse.json({ deleted: true });
}
