import fs from "node:fs";
import { Readable } from "node:stream";
import { get } from "@vercel/blob";
import { NextResponse } from "next/server";
import {
  guessContentType,
  hasBlobStorageConfig,
  resolveLocalMediaPath,
} from "@/lib/media-storage";

/**
 * Streams a private local or Vercel Blob lesson media object with byte-range
 * support for videos and strict `nosniff` / `inline` security headers.
 */
export async function streamStoredMediaResponse(
  objectPath: string,
  kind: "video" | "pdf",
  rangeHeader: string | null,
  cacheControl = "private, no-store"
): Promise<Response> {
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
          result.blob.contentType || guessContentType(blobPathname, kind),
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": cacheControl,
      },
    });
  }

  const absPath = resolveLocalMediaPath(objectPath);
  if (!absPath || !fs.existsSync(absPath)) {
    return NextResponse.json({ error: "Media file not found." }, { status: 404 });
  }

  const stat = await fs.promises.stat(absPath);
  const fileSize = stat.size;
  const contentType = guessContentType(absPath, kind);

  if (rangeHeader && kind === "video") {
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
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": cacheControl,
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
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": cacheControl,
    },
  });
}
