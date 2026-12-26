import fs from "node:fs";
import path from "node:path";
import { del, head } from "@vercel/blob";
import { signPayload, verifySignedPayload } from "@/lib/session-token";

export type MediaBucket = "lesson-videos" | "study-notes-pdfs";

export const LOCAL_UPLOAD_ROOT = path.resolve(
  process.cwd(),
  "storage",
  "uploads"
);

export interface MediaTokenPayload {
  userId: string;
  lessonId: string;
  kind: "video" | "pdf";
  exp: number;
}

export function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").toLowerCase();
}

export function hasBlobStorageConfig(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());
}

export function resolveLocalMediaPath(storedPath: string): string | null {
  if (!storedPath.startsWith("local:")) {
    return null;
  }

  const relative = storedPath.slice("local:".length).replace(/^\/+/, "");
  if (!relative || relative.includes("\0")) {
    return null;
  }

  const resolved = path.resolve(LOCAL_UPLOAD_ROOT, relative);
  if (
    resolved !== LOCAL_UPLOAD_ROOT &&
    !resolved.startsWith(LOCAL_UPLOAD_ROOT + path.sep)
  ) {
    return null;
  }

  return resolved;
}

export function isValidStoredMediaRef(value: string): boolean {
  if (value.startsWith("https://")) {
    try {
      const parsed = new URL(value);
      return (
        parsed.protocol === "https:" &&
        !parsed.username &&
        !parsed.password &&
        value.length <= 512
      );
    } catch {
      return false;
    }
  }

  if (value.startsWith("local:")) {
    return resolveLocalMediaPath(value) !== null;
  }

  if (value.startsWith("blob:")) {
    const pathname = value.slice("blob:".length);
    return (
      pathname.length <= 512 &&
      !pathname.includes("..") &&
      !pathname.includes("\\") &&
      !pathname.includes("\0") &&
      !/\s/.test(pathname) &&
      (pathname.startsWith("lesson-videos/") ||
        pathname.startsWith("study-notes-pdfs/"))
    );
  }

  return false;
}

export async function signMediaAccessToken(params: {
  userId: string;
  lessonId: string;
  kind: "video" | "pdf";
  ttlSeconds?: number;
}): Promise<string> {
  const payload: MediaTokenPayload = {
    userId: params.userId,
    lessonId: params.lessonId,
    kind: params.kind,
    exp: Math.floor(Date.now() / 1000) + (params.ttlSeconds ?? 3600),
  };
  return signPayload(payload);
}

export async function verifyMediaAccessToken(
  token: string
): Promise<MediaTokenPayload | null> {
  const payload = await verifySignedPayload<MediaTokenPayload>(token);
  if (
    !payload ||
    typeof payload.userId !== "string" ||
    typeof payload.lessonId !== "string" ||
    (payload.kind !== "video" && payload.kind !== "pdf") ||
    typeof payload.exp !== "number"
  ) {
    return null;
  }
  if (payload.exp <= Math.floor(Date.now() / 1000)) {
    return null;
  }
  return payload;
}

export async function deleteStoredMedia(storedPath: string | null): Promise<void> {
  if (!storedPath) return;

  if (storedPath.startsWith("local:")) {
    const absPath = resolveLocalMediaPath(storedPath);
    if (!absPath) return;
    try {
      await fs.promises.unlink(absPath);
    } catch {
      // Ignore missing files on cleanup
    }
    return;
  }

  if (storedPath.startsWith("blob:") && hasBlobStorageConfig()) {
    const blobPath = storedPath.slice("blob:".length);
    try {
      await del(blobPath);
    } catch {
      // Ignore blob cleanup errors
    }
  }
}

export function guessContentType(
  filePath: string,
  kind: "video" | "pdf"
): string {
  if (kind === "pdf") {
    return "application/pdf";
  }
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case ".webm":
      return "video/webm";
    case ".mov":
      return "video/quicktime";
    case ".mp4":
    default:
      return "video/mp4";
  }
}

export async function resolveStoredMediaSizeBytes(
  storedPath: string | null | undefined
): Promise<number | null> {
  if (!storedPath) return null;

  if (storedPath.startsWith("local:")) {
    const absPath = resolveLocalMediaPath(storedPath);
    if (!absPath) return null;
    try {
      const stat = await fs.promises.stat(absPath);
      return stat.isFile() && Number.isFinite(stat.size) && stat.size > 0
        ? stat.size
        : null;
    } catch {
      return null;
    }
  }

  if (storedPath.startsWith("blob:") && hasBlobStorageConfig()) {
    const blobPath = storedPath.slice("blob:".length);
    try {
      const meta = await head(blobPath);
      return Number.isFinite(meta.size) && meta.size > 0 ? meta.size : null;
    } catch {
      return null;
    }
  }

  return null;
}
