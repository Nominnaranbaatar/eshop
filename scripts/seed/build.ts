/**
 * Pure, deterministic seed builder: same (seed, anchor) → identical output.
 * No DB access here, so it is unit-testable.
 */
import { CHECKOUT, FREE_SHIPPING_THRESHOLD_MNT, SHIPPING, type ShippingMethod } from "../../src/lib/config";
import type { ShippingAddress } from "../../src/db/schema";
import {
  COUNTRYSIDE,
  SEED_CATEGORIES,
  SEED_PRODUCTS,
  SEED_REVIEW_AUTHORS,
  SEED_REVIEW_TEXTS,
  UB_DISTRICTS,
} from "./catalog";

export const DEFAULT_SEED = 20261218;
const DAY = 86_400_000;
const HOUR = 3_600_000;
const MINUTE = 60_000;

/** mulberry32 — tiny deterministic PRNG. */
export function createRng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(arr: readonly T[]): T => arr[Math.floor(next() * arr.length)]!,
  };
}

export function placeholderUrl(slug: string, n: number) {
  return `/placeholder/${slug}/${n}.svg`;
}

export function photoUrl(slug: string, n: number) {
  return `/images/products/${slug}/${n}.webp`;
}

/** Real photos when the product has them, otherwise placeholder artwork. */
export function seedImageUrls(p: { slug: string; imageCount: number; photos?: number }) {
  return p.photos
    ? Array.from({ length: p.photos }, (_, i) => photoUrl(p.slug, i + 1))
    : Array.from({ length: p.imageCount }, (_, i) => placeholderUrl(p.slug, i + 1));
}

export function skuFor(slug: string, color: string | null, size: string | null) {
  const base = slug
    .split("-")
    .map((w) => w.slice(0, 3))
    .join("")
    .toUpperCase();
  return [base, color?.toUpperCase().slice(0, 4), size].filter(Boolean).join("-");
}

/** VAT contained in a VAT-inclusive amount (10%). */
export function vatOf(totalMnt: number) {
  return Math.round((totalMnt * 10) / 110);
}

export function shippingFor(method: ShippingMethod, subtotalMnt: number) {
  if (method === "ub_standard" && subtotalMnt >= FREE_SHIPPING_THRESHOLD_MNT) return 0;
  return SHIPPING[method].priceMnt;
}

export type SeedOrderStatus =
  | "paid"
  | "processing"
  | "shipped"
  | "delivered"
  | "cancelled"
  | "refunded"
  | "partially_refunded";

export type SeedVariantRow = {
  productSlug: string;
  sku: string;
  color: string | null;
  size: string | null;
  priceMnt: number;
  compareAtMnt: number | null;
  stock: number;
  lowStockThreshold: number;
  position: number;
};

export type BuiltOrder = {
  email: string;
  phone: string;
  status: SeedOrderStatus;
  subtotalMnt: number;
  shippingMnt: number;
  taxMnt: number;
  totalMnt: number;
  refundedMnt: number;
  shippingMethod: ShippingMethod;
  shippingAddress: ShippingAddress;
  carrier: string | null;
  trackingNumber: string | null;
  holdExpiresAt: Date;
  paidAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  items: {
    sku: string;
    productSlug: string;
    productName: string;
    options: { color: string | null; size: string | null };
    imageUrl: string;
    unitPriceMnt: number;
    qty: number;
  }[];
  events: { type: string; status: SeedOrderStatus | "pending" | null; note: string | null; createdAt: Date }[];
  payment: {
    invoiceId: string;
    status: "paid" | "expired";
    amountMnt: number;
    expiresAt: Date;
    paidAt: Date | null;
    lastCheckedAt: Date;
    createdAt: Date;
  };
  refund: { amountMnt: number; reason: string; bankReference: string; createdAt: Date } | null;
};

export function buildSeedData(opts: { anchor: Date; seed?: number; includeOrders?: boolean }) {
  const rng = createRng(opts.seed ?? DEFAULT_SEED);
  const anchor = opts.anchor.getTime();
  const catalogEpoch = anchor - 120 * DAY;

  const categories = SEED_CATEGORIES.map((c, i) => ({
    ...c,
    imageUrl: placeholderUrl(`category-${c.slug}`, 1),
    position: i,
  }));

  const variants: SeedVariantRow[] = [];
  const media: { productSlug: string; type: "image"; url: string; alt: string; position: number }[] = [];

  for (const p of SEED_PRODUCTS) {
    let pos = 0;
    for (const color of p.colors) {
      for (const size of p.sizes ?? [null]) {
        const key = `${color.name}|${size ?? ""}`;
        const override = p.stockOverrides?.[`${color.name}|${size}`] ?? p.stockOverrides?.[key];
        variants.push({
          productSlug: p.slug,
          sku: skuFor(p.slug, color.name, size),
          color: color.name,
          size,
          priceMnt: p.priceMnt,
          compareAtMnt: p.compareAtMnt ?? null,
          stock: override ?? rng.int(2, 24),
          lowStockThreshold: 5,
          position: pos++,
        });
      }
    }
    seedImageUrls(p).forEach((url, i) => {
      media.push({ productSlug: p.slug, type: "image", url, alt: p.name, position: i });
    });
  }

  const reviews: {
    productSlug: string;
    authorName: string;
    rating: number;
    title: string;
    body: string;
    createdAt: Date;
  }[] = [];
  const ratingByProduct = new Map<string, { sum: number; count: number }>();
  for (const p of SEED_PRODUCTS) {
    const count = rng.int(3, 6);
    const authors = [...SEED_REVIEW_AUTHORS];
    for (let i = 0; i < count; i++) {
      const author = authors.splice(Math.floor(rng.next() * authors.length), 1)[0]!;
      const text = rng.pick(SEED_REVIEW_TEXTS);
      reviews.push({
        productSlug: p.slug,
        authorName: author,
        ...text,
        createdAt: new Date(anchor - rng.int(1, 110) * DAY - rng.int(0, 23) * HOUR),
      });
      const r = ratingByProduct.get(p.slug) ?? { sum: 0, count: 0 };
      r.sum += text.rating;
      r.count += 1;
      ratingByProduct.set(p.slug, r);
    }
  }

  const products = SEED_PRODUCTS.map((p, i) => {
    const r = ratingByProduct.get(p.slug)!;
    const createdAt = new Date(catalogEpoch + i * HOUR);
    return {
      slug: p.slug,
      categorySlug: p.category,
      name: p.name,
      description: p.description,
      highlights: p.highlights,
      brand: "Maison",
      tags: p.tags,
      specs: p.specs,
      colors: p.colors.map((c) => ({ ...c, image: seedImageUrls(p)[0]! })),
      status: "active" as const,
      // Featured first: position drives the "Featured" sort.
      position: p.featured ? i : 100 + i,
      ratingAvg: Math.round((r.sum / r.count) * 100) / 100,
      ratingCount: r.count,
      seoTitle: null,
      seoDescription: null,
      createdAt,
      updatedAt: createdAt,
    };
  });

  const orders = opts.includeOrders === false ? [] : buildOrders(rng, anchor, variants);

  return { categories, products, variants, media, reviews, orders };
}

function buildOrders(
  rng: ReturnType<typeof createRng>,
  anchor: number,
  variants: SeedVariantRow[],
): BuiltOrder[] {
  const productBySlug = new Map(SEED_PRODUCTS.map((p) => [p.slug, p]));
  const purchasable = variants.filter((v) => v.stock > 0);
  const customers = Array.from({ length: 20 }, (_, i) => ({
    email: `customer${String(i + 1).padStart(2, "0")}@example.com`,
    phone: `99${String(100000 + i * 3731).slice(-6)}`,
    name: SEED_REVIEW_AUTHORS[i % SEED_REVIEW_AUTHORS.length]!.replace(".", ""),
  }));

  const drafts = Array.from({ length: 120 }, () => ({
    createdAt: anchor - rng.int(0, 89) * DAY - rng.int(1, 23) * HOUR - rng.int(0, 59) * MINUTE,
    r: rng.next(),
  })).sort((a, b) => a.createdAt - b.createdAt);

  let refundSeq = 0;
  return drafts.map((d, idx): BuiltOrder => {
    const customer = rng.pick(customers);
    const lineCount = rng.int(1, 3);
    const chosen = new Map<string, (typeof purchasable)[number]>();
    while (chosen.size < lineCount) {
      const v = rng.pick(purchasable);
      chosen.set(v.sku, v);
    }
    const items = [...chosen.values()].map((v) => {
      const p = productBySlug.get(v.productSlug)!;
      return {
        sku: v.sku,
        productSlug: v.productSlug,
        productName: p.name,
        options: { color: v.color, size: v.size },
        imageUrl: placeholderUrl(v.productSlug, 1),
        unitPriceMnt: v.priceMnt,
        qty: v.priceMnt > 1_000_000 ? 1 : rng.int(1, 2),
      };
    });

    const subtotalMnt = items.reduce((s, it) => s + it.unitPriceMnt * it.qty, 0);
    const countryside = rng.next() < 0.15;
    const shippingMethod: ShippingMethod = countryside ? "countryside" : rng.next() < 0.2 ? "ub_express" : "ub_standard";
    const shippingMnt = shippingFor(shippingMethod, subtotalMnt);
    const totalMnt = subtotalMnt + shippingMnt;

    const ageDays = (anchor - d.createdAt) / DAY;
    let status: SeedOrderStatus;
    if (ageDays >= 8) status = d.r < 0.06 ? "cancelled" : d.r < 0.09 ? "refunded" : d.r < 0.11 ? "partially_refunded" : "delivered";
    else if (ageDays >= 4) status = d.r < 0.5 ? "delivered" : "shipped";
    else if (ageDays >= 2) status = d.r < 0.5 ? "shipped" : "processing";
    else status = d.r < 0.5 ? "processing" : "paid";

    const createdAt = new Date(d.createdAt);
    const cap = (t: number) => new Date(Math.min(t, anchor - MINUTE));
    const paid = status !== "cancelled";
    const paidAt = paid ? cap(d.createdAt + rng.int(1, 20) * MINUTE) : null;

    const events: BuiltOrder["events"] = [
      { type: "status_change", status: "pending", note: "Захиалга үүсгэсэн", createdAt },
    ];
    let last = createdAt;
    const push = (st: SeedOrderStatus, at: Date, note: string | null, type = "status_change") => {
      events.push({ type, status: st, note, createdAt: at });
      last = at;
    };
    if (!paid) {
      push("cancelled", cap(d.createdAt + CHECKOUT.holdMinutes * MINUTE), "Төлбөрийн хугацаа дууссан");
    } else {
      push("paid", paidAt!, "QPay төлбөр баталгаажсан", "payment");
      const reached = ["processing", "shipped", "delivered", "refunded", "partially_refunded"].includes(status);
      if (reached) push("processing", cap(paidAt!.getTime() + rng.int(2, 8) * HOUR), null);
      if (["shipped", "delivered", "refunded", "partially_refunded"].includes(status))
        push("shipped", cap(last.getTime() + rng.int(12, 30) * HOUR), null);
      if (["delivered", "refunded", "partially_refunded"].includes(status))
        push("delivered", cap(last.getTime() + rng.int(12, 48) * HOUR), null);
    }

    let refund: BuiltOrder["refund"] = null;
    let refundedMnt = 0;
    if (status === "refunded" || status === "partially_refunded") {
      refundSeq++;
      refundedMnt = status === "refunded" ? totalMnt : items[0]!.unitPriceMnt;
      if (refundedMnt >= totalMnt && status === "partially_refunded") refundedMnt = Math.floor(totalMnt / 2);
      const at = cap(last.getTime() + rng.int(24, 72) * HOUR);
      refund = {
        amountMnt: refundedMnt,
        reason: "Хэрэглэгчийн хүсэлтээр буцаалт",
        bankReference: `SEED-REF-${String(refundSeq).padStart(4, "0")}`,
        createdAt: at,
      };
      push(status, at, `Буцаалт бүртгэсэн: ${refundedMnt}₮`, "refund");
    }

    const shipped = ["shipped", "delivered", "refunded", "partially_refunded"].includes(status);
    const address: ShippingAddress = countryside
      ? {
          fullName: customer.name,
          phone: customer.phone,
          province: rng.pick(COUNTRYSIDE),
          district: "Төв сум",
          khoroo: `${rng.int(1, 6)}-р баг`,
          line: `${rng.int(1, 30)}-р байр, ${rng.int(1, 80)} тоот`,
        }
      : {
          fullName: customer.name,
          phone: customer.phone,
          province: "Улаанбаатар",
          district: rng.pick(UB_DISTRICTS),
          khoroo: `${rng.int(1, 20)}-р хороо`,
          line: `${rng.int(1, 120)}-р байр, ${rng.int(1, 150)} тоот`,
        };

    return {
      email: customer.email,
      phone: customer.phone,
      status,
      subtotalMnt,
      shippingMnt,
      taxMnt: vatOf(totalMnt),
      totalMnt,
      refundedMnt,
      shippingMethod,
      shippingAddress: address,
      carrier: shipped ? (countryside ? "Монгол шуудан" : "Өөрийн жолооч") : null,
      trackingNumber: shipped && countryside ? `MP${String(100000 + idx * 7919).slice(-7)}` : null,
      holdExpiresAt: new Date(d.createdAt + CHECKOUT.holdMinutes * MINUTE),
      paidAt,
      createdAt,
      updatedAt: last,
      items,
      events,
      payment: {
        invoiceId: `SEED-INV-${String(idx + 1).padStart(4, "0")}`,
        status: paid ? "paid" : "expired",
        amountMnt: totalMnt,
        expiresAt: new Date(d.createdAt + DAY),
        paidAt,
        lastCheckedAt: paidAt ?? cap(d.createdAt + DAY),
        createdAt,
      },
      refund,
    };
  });
}
