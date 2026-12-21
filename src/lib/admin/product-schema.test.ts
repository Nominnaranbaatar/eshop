import { describe, expect, it } from "vitest";
import { productSchema, type ProductInput } from "./product-schema";

const base: ProductInput = {
  id: null,
  slug: "linen-shirt",
  name: "Маалинган цамц",
  description: "",
  highlights: [],
  categoryId: 1,
  brand: "",
  tags: [],
  specs: [],
  colors: [],
  status: "draft",
  seoTitle: "",
  seoDescription: "",
  variants: [{ id: null, sku: "LS-S", color: "Ivory", size: "S", priceMnt: 99_000, compareAtMnt: null, stock: 3, lowStockThreshold: 5 }],
  media: [],
};

const messages = (input: ProductInput) => {
  const r = productSchema.safeParse(input);
  return r.success ? [] : r.error.issues.map((i) => i.message);
};

describe("productSchema", () => {
  it("accepts a valid product", () => expect(messages(base)).toEqual([]));
  it("rejects bad slugs", () => {
    expect(messages({ ...base, slug: "Linen Shirt" })).toContain("slugFormat");
    expect(messages({ ...base, slug: "-x" })).toContain("slugFormat");
  });
  it("rejects duplicate SKUs (case-insensitive) and duplicate color+size", () => {
    const v = base.variants[0]!;
    expect(messages({ ...base, variants: [v, { ...v, sku: "ls-s", size: "M" }] })).toContain("skuDuplicate");
    expect(messages({ ...base, variants: [v, { ...v, sku: "LS-S2", color: "ivory", size: "s" }] })).toContain("comboDuplicate");
  });
  it("needs at least one variant and a sane compare-at price", () => {
    expect(messages({ ...base, variants: [] })).toContain("variants");
    expect(messages({ ...base, variants: [{ ...base.variants[0]!, compareAtMnt: 99_000 }] })).toContain("compareAt");
  });
});
