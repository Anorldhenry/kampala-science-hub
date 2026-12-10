import fs from "node:fs";
import { Readable } from "node:stream";
import { get } from "@vercel/blob";
import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { ensureSchemaReady, getSql } from "@/lib/db";
import {
  guessContentType,
  hasBlobStorageConfig,
  resolveLocalMediaPath,
  verifyMediaAccessToken,
} from "@/lib/media-storage";

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token");
  if (!token) {
    return NextResponse.json({ error: "Missing media token." }, { status: 400 });
  }

  const payload = await verifyMediaAccessToken(token);
  if (!payload) {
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
        WHERE id = ${payload.lessonId}
        LIMIT 1
      `
    : await sql`
        SELECT l.video_url, l.pdf_url
        FROM public.lessons l
        WHERE l.id = ${payload.lessonId}
          AND l.is_published = true
          AND EXISTS (
            SELECT 1
            FROM public.subscriptions s
            JOIN public.holiday_periods hp ON hp.id = s.holiday_period_id
            WHERE s.student_id = ${sessionUser.userId}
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

  if (objectPath.startsWith("blob:")) {
    if (!hasBlobStorageConfig()) {
      return NextResponse.json(
        { error: "Vercel Blob storage is not configured." },
        { status: 503 }
      );
    }

    const blobPathname = objectPath.slice("blob:".length);
    const result = await get(blobPathname, { access: "private" });
    if (!result || result.statusCode !== 200 || !result.stream) {
      return NextResponse.json({ error: "Blob not found." }, { status: 404 });
    }

    return new Response(result.stream, {
      status: 200,
      headers: {
        "Content-Type":
          result.blob.contentType ||
          guessContentType(blobPathname, payload.kind),
        "Cache-Control": "private, no-store",
      },
    });
  }

  const absPath = resolveLocalMediaPath(objectPath);
  if (!absPath || !fs.existsSync(absPath)) {
    return NextResponse.json({ error: "Media file not found." }, { status: 404 });
  }

  const stat = await fs.promises.stat(absPath);
  const fileSize = stat.size;
  const contentType = guessContentType(absPath, payload.kind);
  const rangeHeader = request.headers.get("range");

  if (rangeHeader && payload.kind === "video") {
    const match = rangeHeader.match(/bytes=(\d*)-(\d*)/);
    if (match) {
      const start = match[1] ? Number.parseInt(match[1], 10) : 0;
      const end = match[2]
        ? Math.min(Number.parseInt(match[2], 10), fileSize - 1)
        : fileSize - 1;

      if (
        Number.isNaN(start) ||
        Number.isNaN(end) ||
        start < 0 ||
        start >= fileSize ||
        end < start
      ) {
        return new Response(null, {
          status: 416,
          headers: { "Content-Range": `bytes */${fileSize}` },
        });
      }

      const chunkSize = end - start + 1;
      const nodeStream = fs.createReadStream(absPath, { start, end });
      const webStream = Readable.toWeb(nodeStream) as ReadableStream;

      return new Response(webStream, {
        status: 206,
        headers: {
          "Content-Type": contentType,
          "Content-Length": String(chunkSize),
          "Content-Range": `bytes ${start}-${end}/${fileSize}`,
          "Accept-Ranges": "bytes",
          "Cache-Control": "private, no-store",
        },
      });
    }
  }

  const nodeStream = fs.createReadStream(absPath);
  const webStream = Readable.toWeb(nodeStream) as ReadableStream;

  return new Response(webStream, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(fileSize),
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, no-store",
    },
  });
}
