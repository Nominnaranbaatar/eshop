import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { ProductData } from "@/lib/admin/product-schema";

/** JS string[] → Postgres text[] (drizzle would expand a raw array into a value list). */
const textArray = (a: string[]) => sql`array(select jsonb_array_elements_text(${JSON.stringify(a)}::jsonb))`;

/** Field error keys (`variants.2.sku`) → message keys in mn.admin.productErrors. */
export class ProductSaveError extends Error {
  constructor(readonly fieldErrors: Record<string, string>) {
    super("product_save_failed");
    this.name = "ProductSaveError";
  }
}

/**
 * Saves product + variants + images in ONE transaction. Clear errors for a taken slug, a SKU
 * used by another product and a repeated color+size (also enforced by unique indexes).
 */
export async function saveProduct(p: ProductData): Promise<number> {
  try {
    return await db().transaction(async (tx) => {
      const errors: Record<string, string> = {};
      const { rows: slugTaken } = await tx.execute(sql`
        select 1 from products where slug = ${p.slug} and id <> ${p.id ?? 0}`);
      if (slugTaken.length) errors.slug = "slugTaken";

      const skus = p.variants.map((v) => v.sku);
      const { rows: skuTaken } = await tx.execute(sql`
        select upper(sku) as sku from product_variants
        where upper(sku) in (${sql.join(skus.map((s) => sql`${s.toUpperCase()}`), sql`, `)}) and product_id <> ${p.id ?? 0}`);
      const taken = new Set((skuTaken as { sku: string }[]).map((r) => r.sku));
      p.variants.forEach((v, i) => {
        if (taken.has(v.sku.toUpperCase())) errors[`variants.${i}.sku`] = "skuTaken";
      });
      if (Object.keys(errors).length) throw new ProductSaveError(errors);

      const values = sql`
        ${p.slug}, ${p.name}, ${p.description}, ${textArray(p.highlights)}, ${p.categoryId}, ${p.brand}, ${textArray(p.tags)},
        ${JSON.stringify(p.specs)}::jsonb, ${JSON.stringify(p.colors)}::jsonb, ${p.status}::product_status,
        ${p.seoTitle || null}, ${p.seoDescription || null}`;

      let productId: number;
      if (p.id) {
        const { rows } = await tx.execute(sql`
          update products set (slug, name, description, highlights, category_id, brand, tags, specs, colors, status, seo_title, seo_description)
            = (${values}), updated_at = now()
          where id = ${p.id} returning id`);
        if (rows.length === 0) throw new ProductSaveError({ form: "notFound" });
        productId = p.id;
      } else {
        const { rows } = await tx.execute(sql`
          insert into products (slug, name, description, highlights, category_id, brand, tags, specs, colors, status, seo_title, seo_description)
          values (${values}) returning id`);
        productId = Number((rows[0] as { id: number }).id);
      }

      // Variants: drop removed ones first (frees their SKU / option combo), then update, then insert.
      const keepIds = p.variants.map((v) => v.id).filter((id): id is number => id !== null);
      await tx.execute(sql`
        delete from product_variants where product_id = ${productId}
        ${keepIds.length ? sql`and id not in (${sql.join(keepIds.map((id) => sql`${id}`), sql`, `)})` : sql``}`);
      // Park kept rows on temporary SKUs so swapping two SKUs/options inside one save cannot collide.
      if (keepIds.length) {
        await tx.execute(sql`
          update product_variants set sku = '~tmp-' || id, color = '~tmp-' || id
          where product_id = ${productId} and id in (${sql.join(keepIds.map((id) => sql`${id}`), sql`, `)})`);
      }
      for (const [i, v] of p.variants.entries()) {
        const cols = sql`${v.sku}, ${v.color || null}, ${v.size || null}, ${v.priceMnt}, ${v.compareAtMnt}, ${v.stock}, ${v.lowStockThreshold}, ${i}`;
        if (v.id) {
          const { rows } = await tx.execute(sql`
            update product_variants set (sku, color, size, price_mnt, compare_at_mnt, stock, low_stock_threshold, position) = (${cols})
            where id = ${v.id} and product_id = ${productId} returning id`);
          if (rows.length === 0) throw new ProductSaveError({ [`variants.${i}.sku`]: "variantGone" });
        } else {
          await tx.execute(sql`
            insert into product_variants (product_id, sku, color, size, price_mnt, compare_at_mnt, stock, low_stock_threshold, position)
            values (${productId}, ${cols})`);
        }
      }

      await tx.execute(sql`delete from product_media where product_id = ${productId}`);
      for (const [i, m] of p.media.entries()) {
        await tx.execute(sql`
          insert into product_media (product_id, type, url, alt, position) values (${productId}, 'image', ${m.url}, ${m.alt}, ${i})`);
      }
      return productId;
    });
  } catch (e) {
    if (e instanceof ProductSaveError) throw e;
    const code = (e as { code?: string })?.code ?? (e as { cause?: { code?: string } })?.cause?.code;
    if (code === "23505") throw new ProductSaveError({ form: "duplicate" });
    throw e;
  }
}

/** Inline stock edit (inventory page). */
export async function setVariantStock(variantId: number, stock: number): Promise<boolean> {
  const { rows } = await db().execute(sql`
    update product_variants set stock = ${stock},
      low_stock_alerted_at = case when ${stock} > low_stock_threshold then null else low_stock_alerted_at end
    where id = ${variantId} returning id`);
  return rows.length > 0;
}
