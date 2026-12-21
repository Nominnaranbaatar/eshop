/** Admin product editor validation (shared by the form and the server action). */
import { z } from "zod";

const money = z.coerce.number().int().min(0).max(100_000_000);

export const variantSchema = z.object({
  id: z.number().int().positive().nullable(),
  sku: z.string().trim().min(1, "sku").max(64).regex(/^[A-Za-z0-9._-]+$/, "skuFormat"),
  color: z.string().trim().max(40),
  size: z.string().trim().max(20),
  priceMnt: money.refine((v) => v >= 100, "price"),
  compareAtMnt: money.nullable(),
  stock: z.coerce.number().int().min(0, "stock").max(1_000_000),
  lowStockThreshold: z.coerce.number().int().min(0).max(10_000),
});

export const productSchema = z
  .object({
    id: z.number().int().positive().nullable(),
    slug: z.string().trim().min(1, "slug").max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slugFormat"),
    name: z.string().trim().min(1, "name").max(120),
    description: z.string().trim().max(5_000),
    highlights: z.array(z.string().trim().min(1).max(200)).max(10),
    categoryId: z.coerce.number().int().positive("category"),
    brand: z.string().trim().max(60),
    tags: z.array(z.string().trim().min(1).max(30)).max(20),
    specs: z.array(z.tuple([z.string().trim().min(1).max(60), z.string().trim().min(1).max(200)])).max(30),
    colors: z.array(z.object({ name: z.string().trim().min(1).max(40), hex: z.string().regex(/^#[0-9a-fA-F]{6}$/, "hex") })).max(20),
    status: z.enum(["draft", "active", "archived"]),
    seoTitle: z.string().trim().max(70),
    seoDescription: z.string().trim().max(160),
    variants: z.array(variantSchema).min(1, "variants").max(100),
    media: z.array(z.object({ url: z.string().trim().max(1_000).regex(/^(\/placeholder\/|\/images\/|https:\/\/)/, "mediaUrl"), alt: z.string().trim().max(200) })).max(20),
  })
  .superRefine((p, ctx) => {
    const skus = new Set<string>();
    const combos = new Set<string>();
    p.variants.forEach((v, i) => {
      const sku = v.sku.toUpperCase();
      if (skus.has(sku)) ctx.addIssue({ code: "custom", path: ["variants", i, "sku"], message: "skuDuplicate" });
      skus.add(sku);
      const combo = `${v.color.toLowerCase()}|${v.size.toLowerCase()}`;
      if (combos.has(combo)) ctx.addIssue({ code: "custom", path: ["variants", i, "color"], message: "comboDuplicate" });
      combos.add(combo);
      if (v.compareAtMnt !== null && v.compareAtMnt <= v.priceMnt) {
        ctx.addIssue({ code: "custom", path: ["variants", i, "compareAtMnt"], message: "compareAt" });
      }
    });
  });

export type ProductInput = z.input<typeof productSchema>;
export type ProductData = z.output<typeof productSchema>;

/** "a.b.c" path key used for field errors in the form. */
export const issueKey = (path: PropertyKey[]) => path.map(String).join(".");
