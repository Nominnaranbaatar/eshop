/** Variant selection helpers (pure; shared by the product page and its tests). */

export type VariantLike = {
  id: number;
  color: string | null;
  size: string | null;
  priceMnt: number;
  compareAtMnt: number | null;
  stock: number;
  lowStockThreshold: number;
};

function uniq<T>(xs: T[]): T[] {
  return [...new Set(xs)];
}

export function variantOptions(variants: VariantLike[]) {
  return {
    colors: uniq(variants.map((v) => v.color).filter((c): c is string => c !== null)),
    sizes: uniq(variants.map((v) => v.size).filter((s): s is string => s !== null)),
  };
}

export function findVariant<V extends VariantLike>(variants: V[], color: string | null, size: string | null): V | null {
  return variants.find((v) => v.color === color && v.size === size) ?? null;
}

/** Prefer the first in-stock variant so the page never opens on a sold-out choice. */
export function initialVariant<V extends VariantLike>(variants: V[]): V | null {
  return variants.find((v) => v.stock > 0) ?? variants[0] ?? null;
}

/**
 * When the shopper switches colour, keep their size if that combination exists;
 * otherwise fall back to the first in-stock size of the new colour.
 */
export function selectColor<V extends VariantLike>(variants: V[], color: string, currentSize: string | null): V | null {
  const exact = findVariant(variants, color, currentSize);
  if (exact) return exact;
  const ofColor = variants.filter((v) => v.color === color);
  return ofColor.find((v) => v.stock > 0) ?? ofColor[0] ?? null;
}

export type StockState = { kind: "out" } | { kind: "low"; left: number } | { kind: "in" };

export function stockState(v: Pick<VariantLike, "stock" | "lowStockThreshold"> | null): StockState {
  if (!v || v.stock <= 0) return { kind: "out" };
  if (v.stock <= v.lowStockThreshold) return { kind: "low", left: v.stock };
  return { kind: "in" };
}

/** Is any variant with this size (and the selected colour, if any) in stock? */
export function sizeAvailable(variants: VariantLike[], color: string | null, size: string): boolean {
  return variants.some((v) => v.size === size && (color === null || v.color === color) && v.stock > 0);
}
