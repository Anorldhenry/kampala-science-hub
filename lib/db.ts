import dns from "node:dns";
import fs from "node:fs";
import type { ClientRequestArgs } from "node:http";
import https from "node:https";
import net from "node:net";
import path from "node:path";
import type { Duplex } from "node:stream";
import tls from "node:tls";
import {
  neon,
  neonConfig,
  type NeonQueryFunction,
} from "@neondatabase/serverless";
import { splitSqlStatements } from "@/lib/sql-split";

function assertServerOnly() {
  if (typeof window !== "undefined") {
    throw new Error("Neon database helpers must never run in the browser.");
  }
}

const GOOD_IP_TTL_MS = 5 * 60 * 1000;
const CONNECT_RACE_TIMEOUT_MS = 6_000;

interface CachedGoodIp {
  ip: string;
  recordedAt: number;
}

const globalForDb = globalThis as typeof globalThis & {
  __kshNeonHttpsAgent?: https.Agent;
  __kshNeonGoodIps?: Map<string, CachedGoodIp>;
  __kshNeonTransportConfigured?: boolean;
  __kshSchemaReady?: boolean;
};

function toPlainHeaders(
  headersInit?: RequestInit["headers"]
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headersInit) return out;
  if (headersInit instanceof Headers) {
    headersInit.forEach((value, key) => {
      out[key] = value;
    });
    return out;
  }
  if (Array.isArray(headersInit)) {
    for (const [key, value] of headersInit) {
      out[key] = value;
    }
    return out;
  }
  return { ...headersInit };
}

function isRetryableConnectError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as { code?: unknown; syscall?: unknown };
  if (record.syscall === "connect") return true;
  return (
    record.code === "ETIMEDOUT" ||
    record.code === "ECONNREFUSED" ||
    record.code === "ECONNRESET" ||
    record.code === "EAI_AGAIN" ||
    record.code === "ENOTFOUND"
  );
}

function getGoodIpMap(): Map<string, CachedGoodIp> {
  if (!globalForDb.__kshNeonGoodIps) {
    globalForDb.__kshNeonGoodIps = new Map<string, CachedGoodIp>();
  }
  return globalForDb.__kshNeonGoodIps;
}

/**
 * Opens a TLS socket by racing TCP connections across all DNS addresses for
 * `host`. Prevents `ETIMEDOUT` / >10s hangs when a subset of Neon pooler IPs
 * drop SYN packets on a network while another resolved IP responds quickly.
 */
function connectRaceTlsSocket(
  options: Record<string, unknown>,
  callback: (err: Error | null, stream: Duplex) => void
): void {
  const host = String(options.hostname ?? options.host ?? "");
  const port = Number(options.port ?? 443);
  const servername = String(options.servername ?? host);
  const goodIps = getGoodIpMap();

  const fail = (err: Error) => {
    callback(err, undefined as unknown as Duplex);
  };

  const wrapTls = (rawSocket: net.Socket) => {
    const tlsSocket = tls.connect({
      socket: rawSocket,
      servername,
      ALPNProtocols: ["http/1.1"],
    });
    callback(null, tlsSocket);
  };

  if (net.isIP(host)) {
    const raw = net.connect({ host, port });
    raw.setTimeout(CONNECT_RACE_TIMEOUT_MS, () => {
      raw.destroy(new Error(`TCP connect timed out (${host}:${port}).`));
    });
    raw.once("connect", () => {
      raw.setTimeout(0);
      wrapTls(raw);
    });
    raw.once("error", fail);
    return;
  }

  dns.lookup(host, { all: true }, (dnsErr, addrs) => {
    if (dnsErr || !addrs || addrs.length === 0) {
      fail(dnsErr ?? new Error(`DNS lookup returned no addresses for ${host}.`));
      return;
    }

    const cached = goodIps.get(host);
    const validCached =
      cached && performance.now() - cached.recordedAt < GOOD_IP_TTL_MS
        ? cached.ip
        : null;
    if (cached && !validCached) {
      goodIps.delete(host);
    }

    const ordered = validCached
      ? [
          ...addrs.filter((a) => a.address === validCached),
          ...addrs.filter((a) => a.address !== validCached),
        ]
      : addrs;

    let settled = false;
    let remaining = ordered.length;
    let lastErr: Error | null = null;
    const sockets: net.Socket[] = [];

    const cleanupOthers = (winner: net.Socket | null) => {
      for (const sock of sockets) {
        if (sock !== winner && !sock.destroyed) {
          sock.destroy();
        }
      }
    };

    const failTimer = setTimeout(() => {
      if (settled) return;
      settled = true;
      goodIps.delete(host);
      cleanupOthers(null);
      fail(
        lastErr ??
          new Error(`TCP connect timed out across ${ordered.length} addresses for ${host}.`)
      );
    }, CONNECT_RACE_TIMEOUT_MS);

    for (const addr of ordered) {
      const sock = net.connect({
        host: addr.address,
        port,
        family: addr.family,
      });
      sockets.push(sock);

      sock.once("connect", () => {
        if (settled) {
          sock.destroy();
          return;
        }
        settled = true;
        clearTimeout(failTimer);
        goodIps.set(host, { ip: addr.address, recordedAt: performance.now() });
        cleanupOthers(sock);
        wrapTls(sock);
      });

      sock.once("error", (err) => {
        lastErr = err;
        remaining -= 1;
        if (remaining === 0 && !settled) {
          settled = true;
          clearTimeout(failTimer);
          goodIps.delete(host);
          fail(err);
        }
      });
    }
  });
}

class RacingHttpsAgent extends https.Agent {
  override createConnection(
    options: ClientRequestArgs,
    callback?: (err: Error | null, stream: Duplex) => void
  ): Duplex | null | undefined {
    if (typeof callback === "function") {
      connectRaceTlsSocket(options as Record<string, unknown>, callback);
      return undefined;
    }
    return super.createConnection(options as https.RequestOptions);
  }
}

function singleHttpsFetch(
  agent: https.Agent,
  parsed: URL,
  method: string,
  headers: Record<string, string>,
  body: string | Buffer | undefined,
  signal?: AbortSignal | null
): Promise<Response> {
  return new Promise<Response>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("The operation was aborted.", "AbortError"));
      return;
    }

    const req = https.request(
      {
        agent,
        hostname: parsed.hostname,
        port: parsed.port ? Number(parsed.port) : 443,
        path: `${parsed.pathname}${parsed.search}`,
        method,
        headers,
        timeout: 25_000,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          cleanupAbort();
          const responseHeaders = new Headers();
          for (const [key, value] of Object.entries(res.headers)) {
            if (Array.isArray(value)) {
              for (const item of value) responseHeaders.append(key, item);
            } else if (value !== undefined) {
              responseHeaders.set(key, value);
            }
          }
          const status = res.statusCode ?? 500;
          const payload =
            status === 204 || status === 304 ? null : Buffer.concat(chunks);
          resolve(
            new Response(payload, {
              status,
              statusText: res.statusMessage,
              headers: responseHeaders,
            })
          );
        });
      }
    );

    const onAbort = () => {
      req.destroy(new DOMException("The operation was aborted.", "AbortError"));
    };

    const cleanupAbort = () => {
      signal?.removeEventListener("abort", onAbort);
    };

    signal?.addEventListener("abort", onAbort, { once: true });

    req.on("timeout", () => {
      cleanupAbort();
      req.destroy(new Error("Neon database HTTPS request timed out."));
    });

    req.on("error", (err) => {
      cleanupAbort();
      reject(err);
    });

    if (body !== undefined) {
      req.write(body);
    }
    req.end();
  });
}

/**
 * Configures @neondatabase/serverless to reuse a single global keep-alive
 * `RacingHttpsAgent` across Next.js server/dev bundles so unreachable pooler IPs
 * cannot stall TCP connect past Next.js's 10s `"use cache"` probe threshold.
 */
function configureNeonHttpsTransport() {
  if (typeof window !== "undefined") return;

  let agent = globalForDb.__kshNeonHttpsAgent;
  if (!(agent instanceof RacingHttpsAgent)) {
    agent = new RacingHttpsAgent({
      keepAlive: true,
      maxSockets: 2,
    });
    globalForDb.__kshNeonHttpsAgent = agent;
    globalForDb.__kshNeonTransportConfigured = false;
  }

  if (globalForDb.__kshNeonTransportConfigured && neonConfig.fetchFunction) {
    return;
  }
  globalForDb.__kshNeonTransportConfigured = true;

  const activeAgent: https.Agent = agent;

  neonConfig.fetchFunction = async (
    input: string | URL | Request,
    init?: RequestInit
  ): Promise<Response> => {
    const targetUrl =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    const parsed = new URL(targetUrl);
    const headers = toPlainHeaders(init?.headers);
    const method = init?.method ?? "GET";
    const body =
      typeof init?.body === "string" || Buffer.isBuffer(init?.body)
        ? init.body
        : init?.body instanceof Uint8Array
          ? Buffer.from(init.body)
          : undefined;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await singleHttpsFetch(
          activeAgent,
          parsed,
          method,
          headers,
          body,
          init?.signal
        );
      } catch (err) {
        if (attempt === 2 || !isRetryableConnectError(err)) {
          throw err;
        }
        getGoodIpMap().delete(parsed.hostname);
        await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
      }
    }

    throw new Error("Unreachable Neon HTTPS retry state.");
  };
}

export function getNeonDatabaseUrl(): string | null {
  assertServerOnly();
  const raw = process.env.DATABASE_URL?.trim();
  if (!raw) return null;

  if (
    raw.includes("your-neon-host") ||
    raw.includes("user:password@") ||
    raw === "your-neon-database-url"
  ) {
    return null;
  }

  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
      return null;
    }
    return raw;
  } catch {
    return null;
  }
}

export function hasNeonConfig(): boolean {
  return Boolean(getNeonDatabaseUrl());
}

let cachedUrl: string | null = null;
let cachedSql: NeonQueryFunction<false, false> | null = null;

export function getSql(): NeonQueryFunction<false, false> {
  assertServerOnly();
  configureNeonHttpsTransport();
  const url = getNeonDatabaseUrl();
  if (!url) {
    throw new Error(
      "Neon DATABASE_URL is not configured. Set DATABASE_URL in .env.local."
    );
  }

  if (!cachedSql || cachedUrl !== url) {
    cachedUrl = url;
    cachedSql = neon(url);
  }

  return cachedSql;
}

/**
 * Ensures Neon schema & seed data exist (runs idempotently once per server
 * process across module bundles if tables have not been initialized yet).
 * Avoids storing a shared Promise across `"use cache"` and request scopes.
 */
export async function ensureSchemaReady(): Promise<void> {
  assertServerOnly();
  if (!hasNeonConfig() || globalForDb.__kshSchemaReady) return;

  const sql = getSql();
  const check = await sql`
    SELECT
      to_regclass('public.users') AS users_tbl,
      to_regclass('public.profiles') AS profiles_tbl,
      to_regclass('public.holiday_periods') AS holiday_tbl,
      to_regclass('public.subjects') AS subjects_tbl,
      to_regclass('public.lesson_progress') AS lesson_progress_tbl,
      to_regclass('public.lesson_questions') AS lesson_questions_tbl,
      to_regclass('public.lesson_quizzes') AS lesson_quizzes_tbl,
      to_regclass('public.lesson_quiz_attempts') AS lesson_quiz_attempts_tbl,
      to_regclass('public.password_reset_tokens') AS password_reset_tokens_tbl,
      to_regclass('public.admin_audit_logs') AS admin_audit_logs_tbl,
      to_regclass('public.idx_transactions_flw_tx_id_successful') AS tx_flw_idx,
      EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'users'
          AND column_name = 'username'
      ) AS users_username_col,
      EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'users'
          AND column_name = 'session_version'
      ) AS users_session_version_col,
      EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'profiles'
          AND column_name = 'username'
      ) AS profiles_username_col,
      EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'holiday_periods'
          AND column_name = 'discount_2_percent'
      ) AS holiday_discount_2_col,
      EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'holiday_periods'
          AND column_name = 'discount_3_percent'
      ) AS holiday_discount_3_col,
      EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'holiday_periods'
          AND column_name = 'discount_4_percent'
      ) AS holiday_discount_4_col,
      EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'lessons'
          AND column_name = 'class_level'
      ) AS lessons_class_level_col,
      EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'lessons'
          AND column_name = 'unit_name'
      ) AS lessons_unit_name_col,
      EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'lessons'
          AND column_name = 'is_free_preview'
      ) AS lessons_free_preview_col,
      EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'lessons'
          AND column_name = 'video_size_bytes'
      ) AS lessons_video_size_col,
      EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'lessons'
          AND column_name = 'pdf_size_bytes'
      ) AS lessons_pdf_size_col,
      EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'live_sessions'
          AND column_name = 'class_level'
      ) AS live_sessions_class_level_col
  `;

  const row = check[0] as
    | {
        users_tbl: string | null;
        profiles_tbl: string | null;
        holiday_tbl: string | null;
        subjects_tbl: string | null;
        lesson_progress_tbl: string | null;
        lesson_questions_tbl: string | null;
        lesson_quizzes_tbl: string | null;
        lesson_quiz_attempts_tbl: string | null;
        password_reset_tokens_tbl: string | null;
        admin_audit_logs_tbl: string | null;
        tx_flw_idx: string | null;
        users_username_col: boolean;
        users_session_version_col: boolean;
        profiles_username_col: boolean;
        holiday_discount_2_col: boolean;
        holiday_discount_3_col: boolean;
        holiday_discount_4_col: boolean;
        lessons_class_level_col: boolean;
        lessons_unit_name_col: boolean;
        lessons_free_preview_col: boolean;
        lessons_video_size_col: boolean;
        lessons_pdf_size_col: boolean;
        live_sessions_class_level_col: boolean;
      }
    | undefined;

  if (
    row?.users_tbl &&
    row?.profiles_tbl &&
    row?.holiday_tbl &&
    row?.subjects_tbl &&
    row?.lesson_progress_tbl &&
    row?.lesson_questions_tbl &&
    row?.lesson_quizzes_tbl &&
    row?.lesson_quiz_attempts_tbl &&
    row?.password_reset_tokens_tbl &&
    row?.admin_audit_logs_tbl &&
    row?.tx_flw_idx &&
    row?.users_username_col &&
    row?.users_session_version_col &&
    row?.profiles_username_col &&
    row?.holiday_discount_2_col &&
    row?.holiday_discount_3_col &&
    row?.holiday_discount_4_col &&
    row?.lessons_class_level_col &&
    row?.lessons_unit_name_col &&
    row?.lessons_free_preview_col &&
    row?.lessons_video_size_col &&
    row?.lessons_pdf_size_col &&
    row?.live_sessions_class_level_col
  ) {
    globalForDb.__kshSchemaReady = true;
    return;
  }

  const schemaPath = path.join(process.cwd(), "db", "schema.sql");
  const schemaSql = fs.readFileSync(schemaPath, "utf8");
  const statements = splitSqlStatements(schemaSql);

  await sql.transaction((txn) => [
    txn`SELECT pg_advisory_xact_lock(84210)`,
    ...statements.map((stmt) => txn.query(stmt)),
  ]);
  globalForDb.__kshSchemaReady = true;
}

export function resetSchemaReadyCache(): void {
  globalForDb.__kshSchemaReady = false;
}
