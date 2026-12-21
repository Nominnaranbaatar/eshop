import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { authUsers } from "../neon-auth";

/* ───────────── helpers ───────────── */

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const createdAt = () => ts("created_at").notNull().defaultNow();
const updatedAt = () => ts("updated_at").notNull().defaultNow();
/** Integer MNT (₮). Sums must be computed as bigint in SQL. */
const mnt = (name: string) => integer(name);

/* ───────────── enums ───────────── */

export const productStatus = pgEnum("product_status", ["draft", "active", "archived"]);
export const mediaType = pgEnum("media_type", ["image", "video"]);
export const orderStatus = pgEnum("order_status", [
  "pending",
  "paid",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
  "refunded",
  "partially_refunded",
]);
export const shippingMethod = pgEnum("shipping_method", ["ub_standard", "ub_express", "countryside"]);
export const ebarimtRecipient = pgEnum("ebarimt_recipient", ["citizen", "consumer", "organization"]);
export const paymentStatus = pgEnum("payment_status", [
  "creating",
  "open",
  "paid",
  "expired",
  "create_failed",
  "amount_mismatch",
  "paid_needs_refund",
]);
export const paymentEventSource = pgEnum("payment_event_source", ["create", "callback", "poll", "cron", "admin"]);
export const ebarimtStatus = pgEnum("ebarimt_status", ["pending", "issued", "failed", "result_unknown", "cancelled"]);

/* ───────────── types for jsonb ───────────── */

export type ProductSpec = [label: string, value: string];
export type ProductColor = { name: string; hex: string; image?: string };
export type ShippingAddress = {
  fullName: string;
  phone: string;
  /** аймаг / хот */
  province: string;
  /** дүүрэг / сум */
  district: string;
  /** хороо / баг */
  khoroo: string;
  /** дэлгэрэнгүй хаяг */
  line: string;
};
export type OrderItemOptions = { color?: string | null; size?: string | null };
export type QpayUrl = { name: string; logo: string; link: string };

/* ───────────── catalog ───────────── */

export const categories = pgTable("categories", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  imageUrl: text("image_url"),
  position: integer("position").notNull().default(0),
});

export const products = pgTable(
  "products",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    highlights: text("highlights").array().notNull().default(sql`'{}'::text[]`),
    categoryId: integer("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "restrict" }),
    brand: text("brand").notNull().default(""),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    specs: jsonb("specs").$type<ProductSpec[]>().notNull().default([]),
    colors: jsonb("colors").$type<ProductColor[]>().notNull().default([]),
    status: productStatus("status").notNull().default("draft"),
    position: integer("position").notNull().default(0),
    ratingAvg: real("rating_avg").notNull().default(0),
    ratingCount: integer("rating_count").notNull().default(0),
    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),
    // Mongolian text → 'simple' config (no stemming); fuzzy matching via pg_trgm on name.
    searchTsv: tsvector("search_tsv").generatedAlwaysAs(
      sql`setweight(to_tsvector('simple', coalesce(name, '')), 'A') || setweight(to_tsvector('simple', coalesce(description, '')), 'B') || setweight(to_tsvector('simple', coalesce(brand, '')), 'C')`,
    ),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("products_search_tsv_idx").using("gin", t.searchTsv),
    index("products_name_trgm_idx").using("gin", t.name.op("gin_trgm_ops")),
    index("products_category_status_idx").on(t.categoryId, t.status),
    check("products_rating_count_nonneg", sql`${t.ratingCount} >= 0`),
  ],
);

export const productVariants = pgTable(
  "product_variants",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    sku: text("sku").notNull().unique(),
    color: text("color"),
    size: text("size"),
    priceMnt: mnt("price_mnt").notNull(),
    compareAtMnt: mnt("compare_at_mnt"),
    stock: integer("stock").notNull().default(0),
    lowStockThreshold: integer("low_stock_threshold").notNull().default(5),
    lowStockAlertedAt: ts("low_stock_alerted_at"),
    position: integer("position").notNull().default(0),
  },
  (t) => [
    unique("product_variants_option_uq").on(t.productId, t.color, t.size).nullsNotDistinct(),
    check("product_variants_stock_nonneg", sql`${t.stock} >= 0`),
    check("product_variants_price_nonneg", sql`${t.priceMnt} >= 0`),
    check("product_variants_compare_at_nonneg", sql`${t.compareAtMnt} IS NULL OR ${t.compareAtMnt} >= 0`),
  ],
);

export const productMedia = pgTable(
  "product_media",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    type: mediaType("type").notNull(),
    url: text("url").notNull(),
    alt: text("alt").notNull().default(""),
    position: integer("position").notNull().default(0),
  },
  (t) => [index("product_media_product_idx").on(t.productId, t.position)],
);

/* ───────────── cart & wishlist ───────────── */

export const carts = pgTable("carts", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .unique()
    .references(() => authUsers.id, { onDelete: "cascade" }),
  updatedAt: updatedAt(),
});

export const cartItems = pgTable(
  "cart_items",
  {
    cartId: uuid("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    variantId: integer("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "cascade" }),
    qty: integer("qty").notNull(),
    addedAt: ts("added_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.cartId, t.variantId] }),
    check("cart_items_qty_range", sql`${t.qty} > 0 AND ${t.qty} <= 99`),
  ],
);

export const wishlistItems = pgTable(
  "wishlist_items",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.productId] })],
);

/* ───────────── orders ───────────── */

export const orders = pgTable(
  "orders",
  {
    // Displayed as ORD-<id>
    id: integer("id").primaryKey().generatedAlwaysAsIdentity({ startWith: 1001 }),
    userId: uuid("user_id").references(() => authUsers.id, { onDelete: "set null" }),
    email: text("email").notNull(),
    phone: text("phone").notNull(),
    status: orderStatus("status").notNull().default("pending"),
    subtotalMnt: mnt("subtotal_mnt").notNull(),
    shippingMnt: mnt("shipping_mnt").notNull(),
    /** VAT contained in the total (prices are VAT-inclusive); informational. */
    taxMnt: mnt("tax_mnt").notNull().default(0),
    discountMnt: mnt("discount_mnt").notNull().default(0),
    totalMnt: mnt("total_mnt").notNull(),
    refundedMnt: mnt("refunded_mnt").notNull().default(0),
    currency: text("currency").notNull().default("mnt"),
    shippingMethod: shippingMethod("shipping_method").notNull(),
    shippingAddress: jsonb("shipping_address").$type<ShippingAddress>().notNull(),
    paymentMethod: text("payment_method").notNull().default("qpay"),
    carrier: text("carrier"),
    trackingNumber: text("tracking_number"),
    cartHash: text("cart_hash"),
    holdExpiresAt: ts("hold_expires_at"),
    ebarimtRecipient: ebarimtRecipient("ebarimt_recipient").notNull().default("citizen"),
    /** 8-digit eBarimt consumer number (optional) */
    ebarimtConsumerNo: text("ebarimt_consumer_no"),
    /** 7-digit organization registration number */
    ebarimtCustomerRegNo: text("ebarimt_customer_reg_no"),
    paidAt: ts("paid_at"),
    /** Set only after the confirmation email was actually accepted by the provider. */
    confirmationSentAt: ts("confirmation_sent_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("orders_user_created_idx").on(t.userId, t.createdAt.desc()),
    index("orders_status_created_idx").on(t.status, t.createdAt.desc()),
    // One live pending order per user+cart content (double-submit guard, §11.4)
    uniqueIndex("orders_pending_cart_uq")
      .on(t.userId, t.cartHash)
      .where(sql`${t.status} = 'pending' AND ${t.cartHash} IS NOT NULL`),
    check(
      "orders_amounts_nonneg",
      sql`${t.subtotalMnt} >= 0 AND ${t.shippingMnt} >= 0 AND ${t.taxMnt} >= 0 AND ${t.discountMnt} >= 0 AND ${t.totalMnt} >= 0 AND ${t.refundedMnt} >= 0`,
    ),
    check("orders_refund_le_total", sql`${t.refundedMnt} <= ${t.totalMnt}`),
    check(
      "orders_ebarimt_fields",
      sql`(${t.ebarimtConsumerNo} IS NULL OR ${t.ebarimtConsumerNo} ~ '^[0-9]{8}$') AND (${t.ebarimtCustomerRegNo} IS NULL OR ${t.ebarimtCustomerRegNo} ~ '^[0-9]{7}$')`,
    ),
  ],
);

/** Snapshot of what was bought: editing a product never rewrites history. */
export const orderItems = pgTable(
  "order_items",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: integer("product_id").references(() => products.id, { onDelete: "set null" }),
    variantId: integer("variant_id").references(() => productVariants.id, { onDelete: "set null" }),
    productName: text("product_name").notNull(),
    productSlug: text("product_slug").notNull(),
    sku: text("sku").notNull(),
    options: jsonb("options").$type<OrderItemOptions>().notNull().default({}),
    imageUrl: text("image_url"),
    unitPriceMnt: mnt("unit_price_mnt").notNull(),
    qty: integer("qty").notNull(),
    restockedQty: integer("restocked_qty").notNull().default(0),
  },
  (t) => [
    index("order_items_order_idx").on(t.orderId),
    check("order_items_qty_pos", sql`${t.qty} > 0`),
    check("order_items_restocked_range", sql`${t.restockedQty} >= 0 AND ${t.restockedQty} <= ${t.qty}`),
  ],
);

export const orderEvents = pgTable(
  "order_events",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    /** status_change | payment | email | ebarimt | refund | note */
    type: text("type").notNull(),
    status: orderStatus("status"),
    note: text("note"),
    /** "system" | "customer" | "admin:<uuid>" */
    actor: text("actor").notNull().default("system"),
    createdAt: createdAt(),
  },
  (t) => [index("order_events_order_idx").on(t.orderId, t.createdAt)],
);

/* ───────────── reviews & AI usage ───────────── */

export const reviews = pgTable(
  "reviews",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => authUsers.id, { onDelete: "cascade" }),
    authorName: text("author_name").notNull(),
    rating: smallint("rating").notNull(),
    title: text("title").notNull().default(""),
    body: text("body").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("reviews_user_product_uq").on(t.userId, t.productId),
    index("reviews_product_idx").on(t.productId, t.createdAt.desc()),
    check("reviews_rating_range", sql`${t.rating} BETWEEN 1 AND 5`),
  ],
);

export const aiUsage = pgTable(
  "ai_usage",
  {
    visitorId: text("visitor_id").notNull(),
    feature: text("feature").notNull(),
    /** Calendar day in Asia/Ulaanbaatar */
    day: date("day", { mode: "string" }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.visitorId, t.feature, t.day] }), check("ai_usage_count_nonneg", sql`${t.count} >= 0`)],
);

/** Fingerprint event IDs already accepted: a reused ID is a replay and is rejected (Fingerprint docs). */
export const fingerprintEvents = pgTable(
  "fingerprint_events",
  {
    eventId: text("event_id").primaryKey(),
    visitorId: text("visitor_id").notNull(),
    usedAt: ts("used_at").notNull().defaultNow(),
  },
  (t) => [index("fingerprint_events_used_idx").on(t.usedAt)],
);

/* ───────────── payments (Verify.MN) ───────────── */

export const payments = pgTable(
  "payments",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    /** Null while status = creating (Verify.MN not answered yet). */
    invoiceId: text("invoice_id").unique(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    amountMnt: mnt("amount_mnt").notNull(),
    status: paymentStatus("status").notNull().default("creating"),
    qrText: text("qr_text"),
    qrImage: text("qr_image"),
    urls: jsonb("urls").$type<QpayUrl[]>(),
    expiresAt: ts("expires_at"),
    paidAt: ts("paid_at"),
    lastCheckedAt: ts("last_checked_at"),
    error: text("error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // At most one live payment per order (§8)
    uniqueIndex("payments_one_live_per_order_uq")
      .on(t.orderId)
      .where(sql`${t.status} IN ('creating', 'open')`),
    index("payments_status_idx").on(t.status),
    check("payments_amount_range", sql`${t.amountMnt} BETWEEN 100 AND 100000000`),
  ],
);

/** Audit trail of every payment check/transition (replaces stripe_events). No secrets, no signatures. */
export const paymentEvents = pgTable(
  "payment_events",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    paymentId: integer("payment_id").references(() => payments.id, { onDelete: "set null" }),
    invoiceId: text("invoice_id"),
    source: paymentEventSource("source").notNull(),
    type: text("type").notNull(),
    details: jsonb("details").$type<Record<string, unknown>>(),
    error: text("error"),
    processedAt: ts("processed_at").notNull().defaultNow(),
  },
  (t) => [
    index("payment_events_invoice_idx").on(t.invoiceId),
    index("payment_events_errors_idx")
      .on(t.processedAt.desc())
      .where(sql`${t.error} IS NOT NULL`),
  ],
);

/** Manual bank-transfer refunds recorded by an admin AFTER sending money (no API refunds exist). */
export const refunds = pgTable(
  "refunds",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    amountMnt: mnt("amount_mnt").notNull(),
    reason: text("reason").notNull(),
    method: text("method").notNull().default("bank_transfer"),
    bankReference: text("bank_reference").notNull().unique(),
    restocked: jsonb("restocked").$type<{ orderItemId: number; qty: number }[]>().notNull().default([]),
    createdBy: uuid("created_by").references(() => authUsers.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("refunds_order_idx").on(t.orderId),
    check("refunds_amount_pos", sql`${t.amountMnt} > 0`),
  ],
);

export const ebarimtReceipts = pgTable(
  "ebarimt_receipts",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    /** Reused verbatim on RESULT_UNKNOWN retries (≤24h). */
    idempotencyKey: text("idempotency_key").notNull().unique(),
    ddtd: text("ddtd").unique(),
    status: ebarimtStatus("status").notNull().default("pending"),
    amountMnt: mnt("amount_mnt").notNull(),
    vatMnt: mnt("vat_mnt"),
    // lottery / qrData are deliberately NOT stored: Verify.MN docs forbid keeping them in our system.
    /** Receipt this one re-issues after a partial refund. */
    replacesId: integer("replaces_id"),
    attempts: integer("attempts").notNull().default(0),
    issuedAt: ts("issued_at"),
    cancelledAt: ts("cancelled_at"),
    error: text("error"),
    isCurrent: boolean("is_current").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("ebarimt_receipts_order_idx").on(t.orderId),
    // One receipt per order is "current" (the one that should exist at eBarimt).
    uniqueIndex("ebarimt_receipts_one_current_uq")
      .on(t.orderId)
      .where(sql`${t.isCurrent}`),
    index("ebarimt_receipts_retry_idx")
      .on(t.status)
      .where(sql`${t.status} IN ('pending', 'failed', 'result_unknown')`),
  ],
);

/**
 * Dev-only stand-in for Verify.MN invoices (VERIFY_MN_MODE=mock, refused in production).
 * Lets the full flow — QR page, signed callback, polling, cron — run without real money.
 */
export const mockQpayInvoices = pgTable("mock_qpay_invoices", {
  invoiceId: text("invoice_id").primaryKey(),
  idempotencyKey: text("idempotency_key").notNull().unique(),
  amount: integer("amount").notNull(),
  description: text("description").notNull(),
  callbackUrl: text("callback_url"),
  status: text("status").notNull().default("OPEN"),
  paidAt: ts("paid_at"),
  expiresAt: ts("expires_at").notNull(),
  createdAt: createdAt(),
});
