/** Usage: tsx scripts/db-columns.ts <schema> <table> — prints column names and types. Read-only. */
import { Pool } from "@neondatabase/serverless";
import { existsSync } from "node:fs";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function main() {
  const [schema = "public", table] = process.argv.slice(2);
  if (!table) throw new Error("usage: db-columns <schema> <table>");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL_UNPOOLED });
  try {
    const r = await pool.query(
      `SELECT column_name, data_type, is_nullable FROM information_schema.columns
       WHERE table_schema = $1 AND table_name = $2 ORDER BY ordinal_position`,
      [schema, table],
    );
    for (const c of r.rows) console.log(`${c.column_name.padEnd(20)} ${c.data_type}${c.is_nullable === "NO" ? " NOT NULL" : ""}`);
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
