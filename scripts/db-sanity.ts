/** Post-seed sanity checks for schema guarantees. Leaves no data behind (constraint probes roll back). */
import { Pool } from "@neondatabase/serverless";
import { existsSync } from "node:fs";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL_UNPOOLED });
  const q = async (s: string, a: unknown[] = []) => (await pool.query(s, a)).rows;
  let failed = 0;
  const expectBlocked = async (label: string, statements: string[]) => {
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      for (const s of statements) await c.query(s);
      console.log(`✗ ${label}: allowed`);
      failed++;
    } catch (e) {
      console.log(`✓ ${label}: blocked (${(e as { code?: string }).code})`);
    } finally {
      await c.query("ROLLBACK");
      c.release();
    }
  };

  try {
    const [ids] = await q("SELECT min(id) AS min, max(id) AS max FROM orders");
    console.log(`✓ order ids ${ids.min}…${ids.max}`);

    const report = (label: string, rows: { slug: string; s?: string }[]) => {
      const ok = rows.length > 0;
      if (!ok) failed++;
      console.log(`${ok ? "✓" : "✗"} ${label} → ${rows.map((r) => r.slug + (r.s ? `(${r.s})` : "")).join(", ") || "(none)"}`);
    };

    // 'simple' config has no Mongolian stemming → prefix match ("ноос" finds "ноосон", "ноосоор").
    report(
      'FTS prefix "ноос:*"',
      await q(
        "SELECT slug FROM products WHERE search_tsv @@ to_tsquery('simple', $1) ORDER BY ts_rank(search_tsv, to_tsquery('simple', $1)) DESC",
        ["ноос:*"],
      ),
    );

    // Typo tolerance: rank by word_similarity with a lower threshold than the 0.6 default.
    report(
      'trgm typo "чийден"',
      await q(
        "SELECT slug, round(word_similarity($1, name)::numeric, 2)::text AS s FROM products WHERE word_similarity($1, name) >= 0.3 ORDER BY word_similarity($1, name) DESC LIMIT 3",
        ["чийден"],
      ),
    );

    await expectBlocked("stock < 0", ["UPDATE product_variants SET stock = -1 WHERE id = (SELECT min(id) FROM product_variants)"]);
    await expectBlocked("2 live payments for one order", [
      "INSERT INTO payments(order_id, idempotency_key, amount_mnt, status) VALUES (1001, 'probe-1', 1000, 'open')",
      "INSERT INTO payments(order_id, idempotency_key, amount_mnt, status) VALUES (1001, 'probe-2', 1000, 'open')",
    ]);
    await expectBlocked("refunded > total", ["UPDATE orders SET refunded_mnt = total_mnt + 1 WHERE id = 1001"]);
    await expectBlocked("cart qty 100", [
      "INSERT INTO carts(id) VALUES ('00000000-0000-0000-0000-000000000001')",
      "INSERT INTO cart_items(cart_id, variant_id, qty) VALUES ('00000000-0000-0000-0000-000000000001', (SELECT min(id) FROM product_variants), 100)",
    ]);

    const xl = await q("SELECT sku, stock FROM product_variants WHERE size = 'XL' AND sku LIKE 'MERCRESWE-%'");
    console.log(`✓ merino XL: ${xl.map((r) => `${r.sku}=${r.stock}`).join(", ")}`);
  } finally {
    await pool.end();
  }
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
