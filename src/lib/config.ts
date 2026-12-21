/**
 * Single source of truth for business constants (approved in the interview, 2026-12-18).
 * Money is always integer MNT (₮), VAT included.
 */

export const STORE_NAME = "Maison";
export const STORE_TAGLINE = "Goods for living";

export const CURRENCY = "mnt" as const;
export const TIME_ZONE = "Asia/Ulaanbaatar";

/** Shown on the pay page: the payee name customers see in their bank app. */
export const QPAY_PAYEE_DISPLAY_NAME = "БАТУ МАЙНД";

export const SHIPPING = {
  ub_standard: { priceMnt: 7_000, days: "1–3" },
  ub_express: { priceMnt: 15_000, days: "0" },
  countryside: { priceMnt: 20_000, days: "3–7" },
} as const;
export type ShippingMethod = keyof typeof SHIPPING;

/** Standard UB shipping is free at or above this subtotal. */
export const FREE_SHIPPING_THRESHOLD_MNT = 300_000;

/** "Gifts under X" menu item. */
export const GIFTS_UNDER_MNT = 150_000;

export const CHECKOUT = {
  holdMinutes: 30,
  minAmountMnt: 100,
  maxAmountMnt: 100_000_000,
  maxQtyPerLine: 99,
  invoiceCreateAttempts: 3,
} as const;

/** Verify.MN QPay plan (A4: 1% plan). Used for the fee column in finance CSV. */
export const VERIFY_FEES = {
  plan: "1pct" as "1pct" | "2pct",
  qpayPercent: 1,
  perPaidInvoiceMnt: 50,
  ebarimtPerActionMnt: 20,
};

export const PAGE_SIZE = 9;

export const AI = {
  /** Same model as the source repo (verified in OpenAI model docs, phase 8). */
  model: "gpt-6.2-sol",
  reasoningEffort: "low" as const,
  maxOutputTokens: 2000,
  dailyFreeMessages: 3,
  maxMessages: 20,
  maxMessageChars: 2000,
  maxToolRounds: 3,
};

/**
 * Seller details shown on legal/help pages and in emails. `null` = not provided yet: the line is
 * hidden, and the phase 10 production checklist requires every field before launch.
 * ASSUMPTION (A1): an LLC; the name follows the QPay payee name — confirm with the owner.
 */
export const COMPANY = {
  legalName: "Бату Майнд ХХК" as string,
  registerNo: null as string | null,
  address: null as string | null,
  email: null as string | null,
  phone: null as string | null,
  /** Customer service hours, UB time. */
  hours: "Даваа–Баасан 10:00–18:00" as string,
};

/** ASSUMPTION: returns accepted within 14 days of delivery (unused, original packaging). */
export const RETURN_WINDOW_DAYS = 14;

/** Date the legal texts last changed (shown on the pages). */
export const LEGAL_UPDATED_AT = "2026-12-20";

/**
 * Home page photos. A path under /public (e.g. "/home/hero.jpg") or an ImageKit URL;
 * null = built-in illustration. Sizes and tips: docs/PHOTO_GUIDE.md.
 */
export const HOME_IMAGES = {
  /** Full-width hero, landscape ≥ 2400×1350; keep the left third calm (text sits there). */
  hero: "/images/home/hero.webp" as string | null,
  /** Story section, portrait 4:5 ≥ 1600×2000 (a room, a maker, materials). */
  story: "/images/products/arc-walnut-side-table/2.webp" as string | null,
  /** Two promo tiles, landscape 3:2 ≥ 1800×1200. */
  /** Optional muted looping hero video (MP4/H.264, ≤ ~4 MB); the hero photo is its poster and fallback. */
  heroVideo: "/videos/hero-day-night.mp4" as string | null,
  gifts: "/images/home/gifts.webp" as string | null,
  newIn: "/images/products/cove-boucle-lounge-chair/1.webp" as string | null,
};

/** Category tile photos by category slug, portrait 4:5; overrides categories.image_url. */
export const CATEGORY_IMAGES: Record<string, string> = {
  living: "/images/products/cove-boucle-lounge-chair/1.webp",
  lighting: "/images/products/pleated-linen-table-lamp/1.webp",
  ceramics: "/images/products/terra-vase-trio/1.webp",
  textiles: "/images/products/waffle-wool-throw/1.webp",
  knitwear: "/images/products/cable-knit-cardigan/2.webp",
  accessories: "/images/products/everyday-leather-tote/1.webp",
};
