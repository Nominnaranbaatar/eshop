/** Applies ./drizzle migrations using the unpooled connection. */
import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import { migrate } from "drizzle-orm/neon-serverless/migrator";
import { existsSync } from "node:fs";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function main() {
  const url = process.env.DATABASE_URL_UNPOOLED;
  if (!url) throw new Error("DATABASE_URL_UNPOOLED is not set (.env.local)");

  const pool = new Pool({ connectionString: url });
  try {
    const { rows } = await pool.query(`SELECT to_regclass('neon_auth."user"') IS NOT NULL AS ok`);
    if (!rows[0]?.ok) {
      throw new Error('neon_auth."user" not found. Enable Neon Auth on this branch before migrating.');
    }
    await migrate(drizzle({ client: pool }), { migrationsFolder: "./drizzle" });
    console.log("Migrations applied.");
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
