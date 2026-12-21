/** Cart maths (pure). Prices are integer MNT, VAT included. */
import { CHECKOUT, FREE_SHIPPING_THRESHOLD_MNT } from "@/lib/config";

export type CartLine = {
  variantId: number;
  qty: number;
  slug: string;
  name: string;
  color: string | null;
  size: string | null;
  sku: string;
  priceMnt: number;
  compareAtMnt: number | null;
  stock: number;
  active: boolean;
  image: string | null;
};

export type LineState = "ok" | "reduced" | "unavailable";

/** The most a shopper may hold of a variant right now. */
export function maxQtyFor(stock: number): number {
  return Math.max(0, Math.min(CHECKOUT.maxQtyPerLine, stock));
}

export function lineState(line: Pick<CartLine, "qty" | "stock" | "active">): LineState {
  if (!line.active || line.stock <= 0) return "unavailable";
  if (line.qty > maxQtyFor(line.stock)) return "reduced";
  return "ok";
}

/** Quantity that would actually be bought (stock may have dropped since it was added). */
export function purchasableQty(line: Pick<CartLine, "qty" | "stock" | "active">): number {
  return lineState(line) === "unavailable" ? 0 : Math.min(line.qty, maxQtyFor(line.stock));
}

export function cartTotals(lines: CartLine[]) {
  let subtotal = 0;
  let count = 0;
  let hasIssues = false;
  for (const l of lines) {
    const q = purchasableQty(l);
    subtotal += q * l.priceMnt;
    count += q;
    if (lineState(l) !== "ok") hasIssues = true;
  }
  const freeShippingRemaining = Math.max(0, FREE_SHIPPING_THRESHOLD_MNT - subtotal);
  return {
    subtotal,
    count,
    hasIssues,
    freeShippingRemaining,
    freeShippingProgress: Math.min(1, subtotal / FREE_SHIPPING_THRESHOLD_MNT),
  };
}

/** Quantity after adding `add` to `current`, capped by stock and the per-line limit. */
export function clampAdd(current: number, add: number, stock: number): number {
  return Math.min(current + add, maxQtyFor(stock));
}
