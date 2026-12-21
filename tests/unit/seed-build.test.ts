import { describe, expect, it } from "vitest";
import { buildSeedData, shippingFor, skuFor, vatOf } from "../../scripts/seed/build";

const anchor = new Date("2026-12-18T00:00:00Z");

describe("seed builder", () => {
  it("is deterministic for the same seed and anchor", () => {
    const a = buildSeedData({ anchor });
    const b = buildSeedData({ anchor });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("has 6 categories, 12 products, 3–6 reviews each", () => {
    const d = buildSeedData({ anchor });
    expect(d.categories.map((c) => c.slug)).toEqual([
      "living",
      "lighting",
      "ceramics",
      "textiles",
      "knitwear",
      "accessories",
    ]);
    expect(d.products).toHaveLength(12);
    for (const p of d.products) {
      const n = d.reviews.filter((r) => r.productSlug === p.slug).length;
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThanOrEqual(6);
      expect(p.ratingCount).toBe(n);
    }
  });

  it("merino XL is sold out in both colors; cardigan is Camel XS–XL", () => {
    const d = buildSeedData({ anchor });
    const merino = d.variants.filter((v) => v.productSlug === "merino-crew-sweater");
    expect(merino).toHaveLength(10);
    expect(merino.filter((v) => v.size === "XL").every((v) => v.stock === 0)).toBe(true);
    expect(merino.filter((v) => v.size !== "XL").every((v) => v.stock > 0)).toBe(true);
    const cardigan = d.variants.filter((v) => v.productSlug === "cable-knit-cardigan");
    expect(cardigan.map((v) => `${v.color}/${v.size}`)).toEqual([
      "Camel/XS",
      "Camel/S",
      "Camel/M",
      "Camel/L",
      "Camel/XL",
    ]);
  });

  it("uses approved MNT prices and unique SKUs", () => {
    const d = buildSeedData({ anchor });
    const price = (slug: string) => d.variants.find((v) => v.productSlug === slug)!.priceMnt;
    expect(price("cove-boucle-lounge-chair")).toBe(2_490_000);
    expect(price("speckled-mug-set")).toBe(89_000);
    expect(new Set(d.variants.map((v) => v.sku)).size).toBe(d.variants.length);
    expect(skuFor("arc-walnut-side-table", "Walnut", null)).toBe("ARCWALSIDTAB-WALN");
  });

  it("builds ~90 days of consistent orders on @example.com only", () => {
    const d = buildSeedData({ anchor });
    expect(d.orders.length).toBe(120);
    for (const o of d.orders) {
      expect(o.email.endsWith("@example.com")).toBe(true);
      expect(o.createdAt.getTime()).toBeLessThan(anchor.getTime());
      expect(anchor.getTime() - o.createdAt.getTime()).toBeLessThanOrEqual(90 * 86_400_000);
      const sub = o.items.reduce((s, i) => s + i.unitPriceMnt * i.qty, 0);
      expect(o.subtotalMnt).toBe(sub);
      expect(o.totalMnt).toBe(sub + o.shippingMnt);
      expect(o.refundedMnt).toBeLessThanOrEqual(o.totalMnt);
      expect(o.payment.amountMnt).toBe(o.totalMnt);
      expect(o.totalMnt).toBeGreaterThanOrEqual(100);
      // events are chronological and never in the future
      const times = o.events.map((e) => e.createdAt.getTime());
      expect([...times].sort((a, b) => a - b)).toEqual(times);
      expect(Math.max(...times)).toBeLessThan(anchor.getTime());
      expect(o.paidAt === null).toBe(o.status === "cancelled");
    }
    expect(d.orders.some((o) => o.status === "refunded")).toBe(true);
    expect(d.orders.some((o) => o.status === "delivered")).toBe(true);
  });

  it("can skip orders (production guard)", () => {
    expect(buildSeedData({ anchor, includeOrders: false }).orders).toEqual([]);
  });

  it("shipping and VAT rules", () => {
    expect(shippingFor("ub_standard", 299_999)).toBe(7_000);
    expect(shippingFor("ub_standard", 300_000)).toBe(0);
    expect(shippingFor("ub_express", 900_000)).toBe(15_000);
    expect(shippingFor("countryside", 900_000)).toBe(20_000);
    expect(vatOf(110_000)).toBe(10_000);
  });
});
