/** Prints Postgres version and non-system tables (names only). Read-only. */
import { Pool } from "@neondatabase/serverless";
import { existsSync } from "node:fs";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL_UNPOOLED });
  try {
    const v = await pool.query("SELECT current_setting('server_version') AS v");
    console.log(`Postgres ${v.rows[0].v}`);
    const r = await pool.query(
      `SELECT table_schema, table_name FROM information_schema.tables
       WHERE table_schema NOT IN ('pg_catalog', 'information_schema') ORDER BY 1, 2`,
    );
    console.log(r.rows.length ? r.rows.map((x) => `${x.table_schema}.${x.table_name}`).join("\n") : "(no tables)");
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
