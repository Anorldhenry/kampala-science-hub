import fs from "node:fs";
import path from "node:path";
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { splitSqlStatements } from "@/lib/sql-split";

function assertServerOnly() {
  if (typeof window !== "undefined") {
    throw new Error("Neon database helpers must never run in the browser.");
  }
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
let schemaInitPromise: Promise<void> | null = null;

export function getSql(): NeonQueryFunction<false, false> {
  assertServerOnly();
  const url = getNeonDatabaseUrl();
  if (!url) {
    throw new Error(
      "Neon DATABASE_URL is not configured. Set DATABASE_URL in .env.local."
    );
  }

  if (!cachedSql || cachedUrl !== url) {
    cachedUrl = url;
    cachedSql = neon(url);
    schemaInitPromise = null;
  }

  return cachedSql;
}

/**
 * Ensures Neon schema & seed data exist (runs idempotently once per server
 * instance if tables have not been initialized yet).
 */
export async function ensureSchemaReady(): Promise<void> {
  assertServerOnly();
  if (!hasNeonConfig()) return;

  if (!schemaInitPromise) {
    schemaInitPromise = (async () => {
      const sql = getSql();
      const check = await sql`
        SELECT
          to_regclass('public.users') AS users_tbl,
          to_regclass('public.profiles') AS profiles_tbl,
          to_regclass('public.holiday_periods') AS holiday_tbl,
          to_regclass('public.subjects') AS subjects_tbl
      `;

      const row = check[0] as
        | {
            users_tbl: string | null;
            profiles_tbl: string | null;
            holiday_tbl: string | null;
            subjects_tbl: string | null;
          }
        | undefined;

      if (
        row?.users_tbl &&
        row?.profiles_tbl &&
        row?.holiday_tbl &&
        row?.subjects_tbl
      ) {
        return;
      }

      const schemaPath = path.join(process.cwd(), "db", "schema.sql");
      const schemaSql = fs.readFileSync(schemaPath, "utf8");
      const statements = splitSqlStatements(schemaSql);

      await sql.transaction((txn) => [
        txn`SELECT pg_advisory_xact_lock(84210)`,
        ...statements.map((stmt) => txn.query(stmt)),
      ]);
    })().catch((err) => {
      schemaInitPromise = null;
      throw err;
    });
  }

  return schemaInitPromise;
}

export function resetSchemaReadyCache(): void {
  schemaInitPromise = null;
}
