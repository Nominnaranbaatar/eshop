/**
 * Launch preflight (read-only). Checks the env as if it were production, the seller details,
 * and the database the env points at. Prints key names and counts only — never values.
 *
 *   vercel env pull .env.production.local --environment=production
 *   npm run preflight -- --env-file=.env.production.local
 *
 * Exit code 1 when any ✗ remains.
 */
import { Pool } from "@neondatabase/serverless";
import { existsSync, readFileSync } from "node:fs";
import { COMPANY } from "../src/lib/config";
import { companyChecks, productionEnvChecks, type Check } from "../src/lib/preflight";

const arg = process.argv.find((a) => a.startsWith("--env-file="))?.slice("--env-file=".length);
const envFile = arg ?? (existsSync(".env.production.local") ? ".env.production.local" : ".env.local");
if (!existsSync(envFile)) {
  console.error(`Env file not found: ${envFile}`);
  process.exit(1);
}
process.loadEnvFile(envFile);

async function dbChecks(): Promise<Check[]> {
  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  if (!url) return [{ level: "fail", label: "DB: DATABASE_URL алга" }];
  const pool = new Pool({ connectionString: url });
  const out: Check[] = [];
  const one = async <T>(q: string) => (await pool.query(q)).rows[0] as T;
  try {
    const journal = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")) as { entries: unknown[] };
    const { n: applied } = await one<{ n: number }>(`select count(*)::int as n from drizzle.__drizzle_migrations`);
    out.push(
      applied === journal.entries.length
        ? { level: "ok", label: `DB: migration ${applied}/${journal.entries.length}` }
        : { level: "fail", label: `DB: migration ${applied}/${journal.entries.length} (npm run db:migrate)` },
    );

    const { ok: auth } = await one<{ ok: boolean }>(`select to_regclass('neon_auth."user"') is not null as ok`);
    out.push(auth ? { level: "ok", label: "DB: Neon Auth идэвхтэй" } : { level: "fail", label: "DB: Neon Auth идэвхжээгүй" });

    if (auth) {
      const { n: admins } = await one<{ n: number }>(`select count(*)::int as n from neon_auth."user" where role = 'admin'`);
      out.push(admins > 0 ? { level: "ok", label: `DB: админ ${admins}` } : { level: "fail", label: "DB: админ хэрэглэгч алга (role = 'admin')" });
    }

    const { n: products } = await one<{ n: number }>(`select count(*)::int as n from products where status = 'active'`);
    out.push(products > 0 ? { level: "ok", label: `DB: идэвхтэй бараа ${products}` } : { level: "warn", label: "DB: идэвхтэй бараа алга" });

    const { n: seedOrders } = await one<{ n: number }>(`select count(distinct order_id)::int as n from payments where invoice_id like 'SEED-%'`);
    if (seedOrders > 0) out.push({ level: "fail", label: `DB: жишээ (seed) захиалга ${seedOrders} — production DB-д байж болохгүй` });

    const { n: placeholders } = await one<{ n: number }>(
      `select count(distinct product_id)::int as n from product_media where url like '/placeholder/%'`,
    );
    if (placeholders > 0) out.push({ level: "warn", label: `DB: placeholder зурагтай бараа ${placeholders} — бодит зураг оруулна` });

    const { n: sampleReviews } = await one<{ n: number }>(`select count(*)::int as n from reviews where user_id is null`);
    if (sampleReviews > 0) out.push({ level: "warn", label: `DB: хэрэглэгчгүй (жишээ) сэтгэгдэл ${sampleReviews}` });
  } catch (e) {
    out.push({ level: "fail", label: `DB: шалгаж чадсангүй (${(e as { code?: string }).code ?? "error"})` });
  } finally {
    await pool.end();
  }
  return out;
}

async function main() {
  console.log(`Preflight (${envFile})\n`);
  const sections: [string, Check[]][] = [
    ["Орчны хувьсагч", productionEnvChecks(process.env)],
    ["Компанийн мэдээлэл", companyChecks(COMPANY)],
    ["Өгөгдлийн сан", await dbChecks()],
  ];
  let failed = 0;
  for (const [title, checks] of sections) {
    console.log(title);
    for (const c of checks) {
      if (c.level === "fail") failed++;
      console.log(`  ${c.level === "ok" ? "✓" : c.level === "warn" ? "!" : "✗"} ${c.label}`);
    }
    console.log("");
  }
  console.log(failed === 0 ? "Бэлэн. Дараа нь docs/RUNBOOK_100MNT.md-ийн дагуу бодит туршилт хийнэ." : `${failed} асуудал засах шаардлагатай.`);
  process.exit(failed === 0 ? 0 : 1);
}

main();
