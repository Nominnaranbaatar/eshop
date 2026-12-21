import { describe, expect, it } from "vitest";
import { cartTotals, clampAdd, lineState, maxQtyFor, purchasableQty, type CartLine } from "./totals";

const line = (over: Partial<CartLine>): CartLine => ({
  variantId: 1,
  qty: 1,
  slug: "x",
  name: "X",
  color: null,
  size: null,
  sku: "X",
  priceMnt: 100_000,
  compareAtMnt: null,
  stock: 10,
  active: true,
  image: null,
  ...over,
});

describe("cart totals", () => {
  it("sums purchasable lines", () => {
    const t = cartTotals([line({ qty: 2 }), line({ variantId: 2, qty: 1, priceMnt: 89_000 })]);
    expect(t).toMatchObject({ subtotal: 289_000, count: 3, hasIssues: false, freeShippingRemaining: 11_000 });
  });

  it("free shipping at exactly the threshold", () => {
    expect(cartTotals([line({ qty: 3 })]).freeShippingRemaining).toBe(0);
    expect(cartTotals([line({ qty: 3 })]).freeShippingProgress).toBe(1);
  });

  it("excludes sold-out and inactive lines and flags them", () => {
    const t = cartTotals([line({ stock: 0 }), line({ variantId: 2, active: false }), line({ variantId: 3 })]);
    expect(t).toMatchObject({ subtotal: 100_000, count: 1, hasIssues: true });
  });

  it("caps a line to current stock", () => {
    const l = line({ qty: 5, stock: 2 });
    expect(lineState(l)).toBe("reduced");
    expect(purchasableQty(l)).toBe(2);
  });

  it("limits a line to 99 and to stock", () => {
    expect(maxQtyFor(500)).toBe(99);
    expect(maxQtyFor(-3)).toBe(0);
    expect(clampAdd(98, 5, 500)).toBe(99);
    expect(clampAdd(1, 5, 3)).toBe(3);
  });

  it("empty cart", () => {
    expect(cartTotals([])).toMatchObject({ subtotal: 0, count: 0, freeShippingProgress: 0 });
  });
});
