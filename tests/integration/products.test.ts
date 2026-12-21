import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { productSchema, type ProductInput } from "@/lib/admin/product-schema";
import { ProductSaveError, saveProduct } from "@/server/admin/products";

const slug = `it-prod-${Date.now()}`;

afterAll(async () => {
  await db().execute(sql`delete from products where slug like 'it-prod-%'`);
});

async function categoryId() {
  const { rows } = await db().execute(sql`select id from categories order by id limit 1`);
  return Number((rows[0] as { id: number }).id);
}

const input = async (over: Partial<ProductInput> = {}): Promise<ProductInput> => ({
  id: null,
  slug,
  name: "IT бараа",
  description: "",
  highlights: ["Нэг"],
  categoryId: await categoryId(),
  brand: "",
  tags: ["a", "b"],
  specs: [["Материал", "Маалинга"]],
  colors: [{ name: "Ivory", hex: "#f3eee4" }],
  status: "draft",
  seoTitle: "",
  seoDescription: "",
  variants: [{ id: null, sku: `${slug}-A`.toUpperCase(), color: "Ivory", size: "S", priceMnt: 50_000, compareAtMnt: null, stock: 2, lowStockThreshold: 5 }],
  media: [{ url: "/placeholder/x/1.svg", alt: "x" }],
  ...over,
});

describe("saveProduct", () => {
  it("creates, then updates variants in one transaction (swap SKUs, add, remove)", async () => {
    const id = await saveProduct(productSchema.parse(await input()));
    const { rows: v1 } = await db().execute(sql`select id, sku from product_variants where product_id = ${id}`);
    expect(v1).toHaveLength(1);
    const firstId = Number((v1[0] as { id: number }).id);

    const second = { id: null, sku: `${slug}-B`.toUpperCase(), color: "Ivory", size: "M", priceMnt: 50_000, compareAtMnt: 60_000, stock: 1, lowStockThreshold: 5 };
    await saveProduct(productSchema.parse(await input({ id, variants: [{ ...(await input()).variants[0]!, id: firstId }, second] })));
    const { rows: v2 } = await db().execute(sql`select id, sku from product_variants where product_id = ${id} order by position`);
    expect(v2).toHaveLength(2);

    // Swap the two SKUs: must not trip the unique index mid-transaction.
    const [a, b] = v2 as { id: number; sku: string }[];
    await saveProduct(
      productSchema.parse(
        await input({
          id,
          variants: [
            { id: Number(a!.id), sku: b!.sku, color: "Ivory", size: "S", priceMnt: 50_000, compareAtMnt: null, stock: 2, lowStockThreshold: 5 },
            { id: Number(b!.id), sku: a!.sku, color: "Ivory", size: "M", priceMnt: 50_000, compareAtMnt: null, stock: 1, lowStockThreshold: 5 },
          ],
        }),
      ),
    );
    const { rows: v3 } = await db().execute(sql`select sku from product_variants where id = ${Number(a!.id)}`);
    expect((v3[0] as { sku: string }).sku).toBe(b!.sku);
  });

  it("explains a taken slug and a SKU used by another product", async () => {
    const err = await saveProduct(
      productSchema.parse(await input({ slug: "speckled-mug-set", variants: [{ id: null, sku: "IT-NEW-SKU-1", color: "", size: "", priceMnt: 1000, compareAtMnt: null, stock: 0, lowStockThreshold: 0 }] })),
    ).catch((e) => e);
    expect(err).toBeInstanceOf(ProductSaveError);
    expect((err as ProductSaveError).fieldErrors.slug).toBe("slugTaken");

    const { rows } = await db().execute(sql`select sku from product_variants where product_id <> (select id from products where slug = ${slug}) limit 1`);
    const foreignSku = (rows[0] as { sku: string }).sku;
    const err2 = await saveProduct(
      productSchema.parse(await input({ slug: `${slug}-2`, variants: [{ id: null, sku: foreignSku, color: "", size: "", priceMnt: 1000, compareAtMnt: null, stock: 0, lowStockThreshold: 0 }] })),
    ).catch((e) => e);
    expect((err2 as ProductSaveError).fieldErrors["variants.0.sku"]).toBe("skuTaken");
  });
});
