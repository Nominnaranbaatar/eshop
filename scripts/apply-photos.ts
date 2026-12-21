/**
 * Puts the real product photos (scripts/seed/catalog.ts `photos`) on an existing database
 * without reseeding. Only products whose media are all placeholders are changed, so photos
 * uploaded from /admin are never overwritten.
 *
 *   npm run db:apply-photos            # dry run
 *   npm run db:apply-photos -- --yes   # write
 */
import { Pool } from "@neondatabase/serverless";
import { existsSync } from "node:fs";
import { SEED_PRODUCTS } from "./seed/catalog";
import { seedImageUrls } from "./seed/build";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function main() {
  const write = process.argv.includes("--yes");
  const url = process.env.DATABASE_URL_UNPOOLED;
  if (!url) throw new Error("DATABASE_URL_UNPOOLED is not set (.env.local)");
  const pool = new Pool({ connectionString: url });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const p of SEED_PRODUCTS.filter((x) => x.photos)) {
      const { rows } = await client.query<{ id: number; name: string }>("SELECT id, name FROM products WHERE slug = $1", [p.slug]);
      const product = rows[0];
      if (!product) {
        console.log(`skip ${p.slug}: not in database`);
        continue;
      }
      const media = await client.query<{ url: string }>("SELECT url FROM product_media WHERE product_id = $1", [product.id]);
      if (media.rows.some((m) => !m.url.startsWith("/placeholder/"))) {
        console.log(`skip ${p.slug}: already has non-placeholder media`);
        continue;
      }
      const urls = seedImageUrls(p);
      console.log(`${write ? "set" : "would set"} ${p.slug}: ${urls.length} photo(s)`);
      if (!write) continue;
      await client.query("DELETE FROM product_media WHERE product_id = $1", [product.id]);
      for (const [i, u] of urls.entries()) {
        await client.query("INSERT INTO product_media (product_id, type, url, alt, position) VALUES ($1, 'image', $2, $3, $4)", [
          product.id,
          u,
          product.name,
          i,
        ]);
      }
      await client.query(
        `UPDATE products SET colors = (
           SELECT coalesce(jsonb_agg(jsonb_set(c, '{image}', to_jsonb($2::text))), '[]'::jsonb)
           FROM jsonb_array_elements(colors) c
         ), updated_at = now() WHERE id = $1`,
        [product.id, urls[0]],
      );
    }
    await client.query(write ? "COMMIT" : "ROLLBACK");
    if (!write) console.log("Dry run. Re-run with --yes to write.");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
