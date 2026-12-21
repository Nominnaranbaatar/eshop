import { describe, expect, it } from "vitest";
import {
  findVariant,
  initialVariant,
  selectColor,
  sizeAvailable,
  stockState,
  variantOptions,
  type VariantLike,
} from "./variants";

let id = 0;
const v = (color: string | null, size: string | null, stock: number): VariantLike => ({
  id: ++id,
  color,
  size,
  priceMnt: 249_000,
  compareAtMnt: null,
  stock,
  lowStockThreshold: 5,
});

// Mirrors the merino sweater seed: XL sold out in both colours.
const sweater = ["Oat", "Charcoal"].flatMap((c) => ["XS", "S", "M", "L", "XL"].map((s) => v(c, s, s === "XL" ? 0 : 10)));

describe("variant helpers", () => {
  it("lists options in seed order", () => {
    expect(variantOptions(sweater)).toEqual({ colors: ["Oat", "Charcoal"], sizes: ["XS", "S", "M", "L", "XL"] });
  });

  it("opens on an in-stock variant", () => {
    const allOutFirst = [v("A", null, 0), v("B", null, 3)];
    expect(initialVariant(allOutFirst)?.color).toBe("B");
    expect(initialVariant([v("A", null, 0)])?.color).toBe("A");
    expect(initialVariant([])).toBeNull();
  });

  it("keeps the size when switching colour", () => {
    expect(selectColor(sweater, "Charcoal", "M")).toMatchObject({ color: "Charcoal", size: "M" });
  });

  it("falls back to an in-stock size when the combination is missing", () => {
    const partial = [v("Camel", "S", 0), v("Camel", "M", 2), v("Black", "XL", 1)];
    expect(selectColor(partial, "Camel", "XL")).toMatchObject({ color: "Camel", size: "M" });
  });

  it("marks sold-out sizes", () => {
    expect(sizeAvailable(sweater, "Oat", "XL")).toBe(false);
    expect(sizeAvailable(sweater, "Oat", "L")).toBe(true);
  });

  it("derives the stock label", () => {
    expect(stockState(null)).toEqual({ kind: "out" });
    expect(stockState({ stock: 0, lowStockThreshold: 5 })).toEqual({ kind: "out" });
    expect(stockState({ stock: 3, lowStockThreshold: 5 })).toEqual({ kind: "low", left: 3 });
    expect(stockState({ stock: 30, lowStockThreshold: 5 })).toEqual({ kind: "in" });
  });

  it("finds variants without colour/size", () => {
    const single = [v(null, null, 4)];
    expect(findVariant(single, null, null)).toBe(single[0]);
  });
});
