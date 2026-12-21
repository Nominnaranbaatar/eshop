import { Pool } from "@neondatabase/serverless";

/**
 * Direct DB access for e2e setup only (granting the test admin role, cleanup).
 * Touches only throwaway @example.com users and `e2e-` products — never real data.
 */
let pool: Pool | null = null;

function getPool() {
  if (!pool) {
    process.loadEnvFile(".env.local");
    pool = new Pool({ connectionString: process.env.DATABASE_URL });
  }
  return pool;
}

export async function query<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const { rows } = await getPool().query(text, params);
  return rows as T[];
}

export async function makeAdmin(email: string) {
  if (!email.endsWith("@example.com")) throw new Error("only test accounts");
  await query(`update neon_auth."user" set role = 'admin' where email = $1`, [email]);
}

export async function closeDb() {
  await pool?.end();
  pool = null;
}
