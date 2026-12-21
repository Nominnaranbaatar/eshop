/**
 * Phase 1 acceptance: seeding twice (--reset, fixed anchor) yields byte-identical tables.
 * DESTRUCTIVE: truncates public tables. Use a dev/test branch only.
 */
import { Pool } from "@neondatabase/serverless";
import { existsSync } from "node:fs";
import { PUBLIC_TABLES, runSeed } from "./seed/index";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function checksums(): Promise<Record<string, string>> {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL_UNPOOLED });
  try {
    const out: Record<string, string> = {};
    for (const t of PUBLIC_TABLES) {
      const { rows } = await pool.query(
        `SELECT count(*)::int AS n, md5(coalesce(string_agg(x::text, E'\\n' ORDER BY x::text), '')) AS h FROM "public"."${t}" x`,
      );
      out[t] = `${rows[0].n}:${rows[0].h}`;
    }
    return out;
  } finally {
    await pool.end();
  }
}

async function main() {
  const args = ["--reset", "--anchor=2026-12-18"];
  await runSeed(args);
  const first = await checksums();
  await runSeed(args);
  const second = await checksums();

  let ok = true;
  for (const t of PUBLIC_TABLES) {
    const same = first[t] === second[t];
    ok &&= same;
    console.log(`${same ? "✓" : "✗"} ${t.padEnd(18)} ${first[t]}`);
  }
  console.log(ok ? "\nSeed is deterministic." : "\nSeed output differs between runs!");
  process.exit(ok ? 0 : 1);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
