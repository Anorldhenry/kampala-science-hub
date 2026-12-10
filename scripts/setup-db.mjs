import fs from "node:fs";
import path from "node:path";
import { neon } from "@neondatabase/serverless";
import { splitSqlStatements } from "../lib/sql-split.ts";

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;

  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

async function main() {
  loadEnvLocal();

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (
    !databaseUrl ||
    databaseUrl.includes("your-neon-host") ||
    databaseUrl.includes("user:password@")
  ) {
    console.error(
      "Error: DATABASE_URL is not configured in .env.local.\n" +
        "Paste your Neon PostgreSQL connection string into .env.local:\n" +
        "  DATABASE_URL=postgresql://<user>:<password>@<host>/<db>?sslmode=require"
    );
    process.exit(1);
  }

  const schemaPath = path.join(process.cwd(), "db", "schema.sql");
  const schemaSql = fs.readFileSync(schemaPath, "utf8");
  const statements = splitSqlStatements(schemaSql);

  const sql = neon(databaseUrl);

  console.log(`Applying ${statements.length} SQL statements to Neon...`);
  await sql.transaction((txn) => [
    txn`SELECT pg_advisory_xact_lock(84210)`,
    ...statements.map((stmt) => txn.query(stmt)),
  ]);

  const subjects = await sql`
    SELECT slug, name FROM public.subjects ORDER BY name ASC
  `;
  const periods = await sql`
    SELECT name, base_price_ugx, is_active FROM public.holiday_periods ORDER BY start_date DESC
  `;
  const admins = await sql`
    SELECT count(*)::int AS count FROM public.profiles WHERE role = 'admin'
  `;

  console.log("Neon schema setup complete.");
  console.log(
    "Subjects:",
    subjects.map((s) => `${s.name} (${s.slug})`).join(", ")
  );
  console.log("Holiday periods:", periods.length, "| Admins:", admins[0]?.count ?? 0);
}

main().catch((err) => {
  console.error("Failed to initialize Neon database:", err);
  process.exit(1);
});
