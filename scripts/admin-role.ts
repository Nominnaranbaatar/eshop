/**
 * Grant or revoke the admin role (neon_auth.user.role, decision A14).
 * The person must already have signed up on the site with this email.
 *
 *   npm run admin:grant -- you@example.mn
 *   npm run admin:grant -- you@example.mn --revoke
 *   npm run admin:grant -- --list
 *
 * Uses DATABASE_URL_UNPOOLED from .env.local (or --env-file for another database).
 */
import { Pool } from "@neondatabase/serverless";
import { existsSync } from "node:fs";

const envFile = process.argv.find((a) => a.startsWith("--env-file="))?.split("=")[1];
if (envFile) process.loadEnvFile(envFile);
else if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function main() {
  const args = process.argv.slice(2).filter((a) => !a.startsWith("--env-file="));
  const list = args.includes("--list");
  const revoke = args.includes("--revoke");
  const email = args.find((a) => !a.startsWith("--"))?.trim().toLowerCase();
  if (!list && !email) {
    console.error("Usage: npm run admin:grant -- <email> [--revoke] | --list");
    process.exit(2);
  }

  const url = process.env.DATABASE_URL_UNPOOLED;
  if (!url) throw new Error("DATABASE_URL_UNPOOLED is not set");
  const pool = new Pool({ connectionString: url });
  try {
    if (list) {
      const { rows } = await pool.query<{ email: string }>(
        `select email from neon_auth."user" where 'admin' = any(string_to_array(replace(coalesce(role, ''), ' ', ''), ',')) order by email`,
      );
      console.log(rows.length ? rows.map((r) => `admin: ${r.email}`).join("\n") : "No admins yet.");
      return;
    }
    const { rows } = await pool.query<{ id: string; role: string | null }>(
      `select id, role from neon_auth."user" where lower(email) = $1`,
      [email],
    );
    const user = rows[0];
    if (!user) {
      console.error(`No user with email ${email}. Sign up on the site first (/auth/sign-up), then run this again.`);
      process.exit(1);
    }
    const roles = new Set((user.role ?? "").split(",").map((r) => r.trim()).filter(Boolean));
    if (revoke) roles.delete("admin");
    else {
      roles.delete("user");
      roles.add("admin");
    }
    const next = roles.size ? [...roles].join(",") : "user";
    await pool.query(`update neon_auth."user" set role = $2 where id = $1`, [user.id, next]);
    console.log(`${email}: role ${user.role ?? "(none)"} → ${next}`);
    console.log(revoke ? "Admin access removed." : "Done. Open /admin (sign out and in again if a page was already open).");
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
