import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { put } from "@vercel/blob";
import { NextResponse, type NextRequest } from "next/server";
import { requireApiRole } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import {
  hasBlobStorageConfig,
  LOCAL_UPLOAD_ROOT,
  sanitizeFileName,
  type MediaBucket,
} from "@/lib/media-storage";
import { checkRateLimit } from "@/lib/rate-limit";
import { hasValidMediaMagicBytes, isValidUuid } from "@/lib/validation";

const ALLOWED_VIDEO_TYPES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
]);
const ALLOWED_PDF_TYPES = new Set(["application/pdf"]);
const MAX_VIDEO_BYTES = 500 * 1024 * 1024;
const MAX_PDF_BYTES = 50 * 1024 * 1024;

export async function POST(request: NextRequest) {
  const auth = await requireApiRole(["teacher", "admin"], request);
  if ("error" in auth) return auth.error;

  const rateLimit = checkRateLimit(`upload:${auth.ctx.userId}`, 20, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many uploads. Please wait a moment and try again." },
      {
        status: 429,
        headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
      }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart/form-data upload." },
      { status: 400 }
    );
  }

  const file = formData.get("file");
  const kind = formData.get("kind");
  const subjectId = formData.get("subjectId");

  if (
    !(file instanceof File) ||
    (kind !== "video" && kind !== "pdf") ||
    !isValidUuid(subjectId)
  ) {
    return NextResponse.json(
      { error: "file, kind ('video' | 'pdf'), and valid subjectId are required." },
      { status: 400 }
    );
  }

  const allowedTypes = kind === "video" ? ALLOWED_VIDEO_TYPES : ALLOWED_PDF_TYPES;
  const maxBytes = kind === "video" ? MAX_VIDEO_BYTES : MAX_PDF_BYTES;

  if (!allowedTypes.has(file.type)) {
    return NextResponse.json(
      {
        error:
          kind === "video"
            ? "Video must be MP4, WebM, or MOV."
            : "Study notes must be a PDF file.",
      },
      { status: 400 }
    );
  }

  if (file.size <= 0 || file.size > maxBytes) {
    return NextResponse.json(
      {
        error:
          kind === "video"
            ? "Video file size must be between 1 byte and 500 MB."
            : "PDF file size must be between 1 byte and 50 MB.",
      },
      { status: 400 }
    );
  }

  const headerBuf = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (!hasValidMediaMagicBytes(headerBuf, kind, file.type)) {
    return NextResponse.json(
      {
        error:
          kind === "video"
            ? "Uploaded file content does not match an MP4, WebM, or MOV video."
            : "Uploaded file content is not a valid PDF document.",
      },
      { status: 400 }
    );
  }

  await ensureSchemaReady();
  const sql = getSql();
  const subjectRows = await sql`
    SELECT slug FROM public.subjects WHERE id = ${subjectId}::uuid LIMIT 1
  `;
  const subjectSlug = subjectRows[0]?.slug as string | undefined;
  if (!subjectSlug) {
    return NextResponse.json(
      { error: "Invalid subjectId." },
      { status: 400 }
    );
  }

  const bucket: MediaBucket =
    kind === "video" ? "lesson-videos" : "study-notes-pdfs";
  const safeName = sanitizeFileName(file.name) || `${kind}.${kind === "video" ? "mp4" : "pdf"}`;
  const relativeKey = `${bucket}/${subjectSlug}/${auth.ctx.userId}/${Date.now()}-${safeName}`;

  if (hasBlobStorageConfig()) {
    const blob = await put(relativeKey, file, {
      access: "private",
      addRandomSuffix: false,
      contentType: file.type,
    });
    return NextResponse.json(
      { path: `blob:${blob.pathname}`, sizeBytes: file.size },
      { status: 201 }
    );
  }

  if (process.env.VERCEL === "1") {
    return NextResponse.json(
      {
        error:
          "Local file uploads are unavailable on Vercel without BLOB_READ_WRITE_TOKEN. Configure Vercel Blob or paste an external HTTPS link.",
      },
      { status: 503 }
    );
  }

  const destPath = path.resolve(LOCAL_UPLOAD_ROOT, relativeKey);
  if (!destPath.startsWith(LOCAL_UPLOAD_ROOT + path.sep)) {
    return NextResponse.json({ error: "Invalid upload path." }, { status: 400 });
  }

  await fs.promises.mkdir(path.dirname(destPath), { recursive: true });
  const nodeStream = Readable.fromWeb(
    file.stream() as unknown as NodeReadableStream
  );
  await pipeline(nodeStream, fs.createWriteStream(destPath));

  return NextResponse.json(
    { path: `local:${relativeKey}`, sizeBytes: file.size },
    { status: 201 }
  );
}
