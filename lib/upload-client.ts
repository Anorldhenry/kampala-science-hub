export interface UploadProgressSnapshot {
  kind: "video" | "pdf";
  fileName: string;
  loadedBytes: number;
  totalBytes: number;
  percent: number;
  bytesPerSecond: number;
  etaSeconds: number | null;
}

export function computeUploadProgress(
  loadedBytes: number,
  totalBytes: number,
  elapsedMs: number
): Omit<UploadProgressSnapshot, "kind" | "fileName"> {
  const safeLoaded = Math.max(0, Number.isFinite(loadedBytes) ? loadedBytes : 0);
  const safeTotal = Math.max(0, Number.isFinite(totalBytes) ? totalBytes : 0);
  const percent =
    safeTotal > 0 ? Math.min(100, Math.round((safeLoaded / safeTotal) * 100)) : 0;

  const bytesPerSecond =
    elapsedMs >= 100 && safeLoaded > 0
      ? Math.round((safeLoaded / elapsedMs) * 1000)
      : 0;

  const etaSeconds =
    bytesPerSecond > 0 && safeTotal > safeLoaded
      ? Math.ceil((safeTotal - safeLoaded) / bytesPerSecond)
      : null;

  return {
    loadedBytes: safeLoaded,
    totalBytes: safeTotal,
    percent,
    bytesPerSecond,
    etaSeconds,
  };
}

export function formatBytesCompact(bytes: number): string {
  const safe = Math.max(0, bytes);
  if (safe >= 1024 * 1024 * 1024) {
    return `${(safe / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (safe >= 1024 * 1024) {
    return `${(safe / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (safe >= 1024) {
    return `${Math.round(safe / 1024)} KB`;
  }
  return `${Math.round(safe)} B`;
}

/**
 * Formats file sizes cleanly for student metered-data badges
 * (e.g. "38 MB", "1.2 MB", "450 KB").
 */
export function formatMediaSizeLabel(
  bytes: number | null | undefined
): string | null {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes <= 0) {
    return null;
  }
  if (bytes >= 1024 * 1024 * 1024) {
    const gb = bytes / (1024 * 1024 * 1024);
    return `${gb.toFixed(2).replace(/\.?0+$/, "")} GB`;
  }
  if (bytes >= 1024 * 1024) {
    const mb = bytes / (1024 * 1024);
    return `${mb >= 10 ? Math.round(mb) : Number(mb.toFixed(1))} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${Math.round(bytes)} B`;
}

export function formatUploadSpeed(bytesPerSecond: number): string {
  if (bytesPerSecond <= 0) return "Calculating...";
  if (bytesPerSecond >= 1024 * 1024) {
    return `${(bytesPerSecond / (1024 * 1024)).toFixed(1)} MB/s`;
  }
  return `${Math.max(1, Math.round(bytesPerSecond / 1024))} KB/s`;
}

export function formatEtaSeconds(seconds: number | null): string {
  if (seconds === null || seconds <= 0) return "";
  if (seconds < 60) return `~${seconds}s left`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return secs > 0 ? `~${mins}m ${secs}s left` : `~${mins}m left`;
}

export class UploadCancelledError extends Error {
  constructor() {
    super("Upload cancelled.");
    this.name = "UploadCancelledError";
  }
}

export interface UploadedMediaResult {
  path: string;
  sizeBytes: number;
}

export function uploadMediaWithProgress(params: {
  file: File;
  kind: "video" | "pdf";
  subjectId: string;
  onProgress: (snapshot: UploadProgressSnapshot) => void;
  onRegisterAbort?: (abortFn: () => void) => void;
}): Promise<UploadedMediaResult> {
  const { file, kind, subjectId, onProgress, onRegisterAbort } = params;

  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("kind", kind);
    formData.append("subjectId", subjectId);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/teacher/upload", true);
    xhr.withCredentials = true;

    const startedAt = Date.now();
    let lastReportAt = 0;

    onRegisterAbort?.(() => {
      xhr.abort();
    });

    onProgress({
      kind,
      fileName: file.name,
      loadedBytes: 0,
      totalBytes: file.size,
      percent: 0,
      bytesPerSecond: 0,
      etaSeconds: null,
    });

    xhr.upload.onprogress = (event) => {
      const now = Date.now();
      const total = event.lengthComputable ? event.total : file.size;
      const done = total > 0 && event.loaded >= total;
      if (!done && now - lastReportAt < 100) {
        return;
      }
      lastReportAt = now;
      const stats = computeUploadProgress(event.loaded, total, now - startedAt);
      onProgress({
        kind,
        fileName: file.name,
        ...stats,
      });
    };

    xhr.onload = () => {
      let payload: { path?: string; sizeBytes?: number; error?: string } | null =
        null;
      try {
        payload = xhr.responseText
          ? (JSON.parse(xhr.responseText) as {
              path?: string;
              sizeBytes?: number;
              error?: string;
            })
          : null;
      } catch {
        payload = null;
      }

      if (xhr.status >= 200 && xhr.status < 300 && payload?.path) {
        const elapsed = Date.now() - startedAt;
        const finalStats = computeUploadProgress(file.size, file.size, elapsed);
        onProgress({
          kind,
          fileName: file.name,
          ...finalStats,
          percent: 100,
          etaSeconds: 0,
        });
        resolve({
          path: payload.path,
          sizeBytes:
            typeof payload.sizeBytes === "number" && payload.sizeBytes > 0
              ? payload.sizeBytes
              : file.size,
        });
        return;
      }

      reject(
        new Error(
          payload?.error ||
            `${kind.toUpperCase()} upload failed (HTTP ${xhr.status}).`
        )
      );
    };

    xhr.onerror = () => {
      reject(
        new Error(
          `Network connection dropped while uploading ${file.name}. Try again or paste an HTTPS link.`
        )
      );
    };

    xhr.onabort = () => {
      reject(new UploadCancelledError());
    };

    xhr.send(formData);
  });
}
