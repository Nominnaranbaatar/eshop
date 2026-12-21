/**
 * Usage:
 *   npm run db:seed                  # empty DB only
 *   npm run db:seed -- --reset       # TRUNCATE public tables (never neon_auth) then seed
 *   npm run db:seed -- --anchor=2026-12-18   # fixed "today" for reproducible output
 *
 * Production guard: orders are NEVER seeded in production; catalog needs --allow-production.
 */
import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import { sql } from "drizzle-orm";
import { existsSync } from "node:fs";
import * as schema from "../../src/db/schema";
import { buildSeedData } from "./build";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

export const PUBLIC_TABLES = [
  "mock_qpay_invoices",
  "ebarimt_receipts",
  "refunds",
  "payment_events",
  "payments",
  "order_events",
  "order_items",
  "orders",
  "reviews",
  "wishlist_items",
  "cart_items",
  "carts",
  "product_media",
  "product_variants",
  "products",
  "categories",
  "ai_usage",
  "fingerprint_events",
] as const;

function parseArgs(argv: string[]) {
  const flags = new Set(argv.filter((a) => a.startsWith("--") && !a.includes("=")));
  const anchorArg = argv.find((a) => a.startsWith("--anchor="))?.split("=")[1];
  const anchor = anchorArg ? new Date(`${anchorArg}T00:00:00Z`) : new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
  if (Number.isNaN(anchor.getTime())) throw new Error("--anchor must be YYYY-MM-DD");
  return {
    reset: flags.has("--reset"),
    allowProduction: flags.has("--allow-production"),
    anchor,
  };
}

export async function runSeed(argv: string[]) {
  const args = parseArgs(argv);
  const isProduction = process.env.VERCEL_ENV === "production" || process.env.APP_ENV === "production" || process.env.SEED_TARGET === "production";
  if (isProduction && !args.allowProduction) {
    throw new Error("Refusing to seed production without --allow-production (orders are never seeded there).");
  }
  const url = process.env.DATABASE_URL_UNPOOLED;
  if (!url) throw new Error("DATABASE_URL_UNPOOLED is not set (.env.local)");

  const pool = new Pool({ connectionString: url });
  const db = drizzle({ client: pool, schema });
  const data = buildSeedData({ anchor: args.anchor, includeOrders: !isProduction });

  try {
    await db.transaction(async (tx) => {
      if (args.reset) {
        // Public schema only. neon_auth is never touched.
        await tx.execute(sql.raw(`TRUNCATE ${PUBLIC_TABLES.map((t) => `"public"."${t}"`).join(", ")} RESTART IDENTITY CASCADE`));
      } else {
        const [{ n }] = (await tx.execute(sql`SELECT count(*)::int AS n FROM products`)).rows as { n: number }[];
        if (n > 0) throw new Error("Database already has products. Re-run with --reset.");
      }

      const cats = await tx.insert(schema.categories).values(data.categories).returning();
      const catId = new Map(cats.map((c) => [c.slug, c.id]));

      const prods = await tx
        .insert(schema.products)
        .values(data.products.map(({ categorySlug, ...p }) => ({ ...p, categoryId: catId.get(categorySlug)! })))
        .returning({ id: schema.products.id, slug: schema.products.slug });
      const prodId = new Map(prods.map((p) => [p.slug, p.id]));

      const vars = await tx
        .insert(schema.productVariants)
        .values(data.variants.map(({ productSlug, ...v }) => ({ ...v, productId: prodId.get(productSlug)! })))
        .returning({ id: schema.productVariants.id, sku: schema.productVariants.sku });
      const varId = new Map(vars.map((v) => [v.sku, v.id]));

      await tx
        .insert(schema.productMedia)
        .values(data.media.map(({ productSlug, ...m }) => ({ ...m, productId: prodId.get(productSlug)! })));

      await tx.insert(schema.reviews).values(
        data.reviews.map(({ productSlug, ...r }) => ({
          ...r,
          productId: prodId.get(productSlug)!,
          userId: null,
          updatedAt: r.createdAt,
        })),
      );

      for (const o of data.orders) {
        const { items, events, payment, refund, ...order } = o;
        const [row] = await tx.insert(schema.orders).values({ ...order, userId: null }).returning({ id: schema.orders.id });
        const orderId = row!.id;
        await tx.insert(schema.orderItems).values(
          items.map((it) => ({
            ...it,
            orderId,
            productId: prodId.get(it.productSlug)!,
            variantId: varId.get(it.sku)!,
          })),
        );
        await tx.insert(schema.orderEvents).values(events.map((e) => ({ ...e, orderId, actor: "system" })));
        const [pay] = await tx
          .insert(schema.payments)
          .values({ ...payment, orderId, idempotencyKey: `order-${orderId}-1`, updatedAt: payment.lastCheckedAt })
          .returning({ id: schema.payments.id });
        await tx.insert(schema.paymentEvents).values({
          paymentId: pay!.id,
          invoiceId: payment.invoiceId,
          source: "cron",
          type: payment.status === "paid" ? "seed_paid" : "seed_expired",
          processedAt: payment.lastCheckedAt,
        });
        if (refund) await tx.insert(schema.refunds).values({ ...refund, orderId, restocked: [] });
      }
    });
  } finally {
    await pool.end();
  }

  return {
    categories: data.categories.length,
    products: data.products.length,
    variants: data.variants.length,
    reviews: data.reviews.length,
    orders: data.orders.length,
  };
}

const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/seed/index.ts");
if (isMain) {
  runSeed(process.argv.slice(2))
    .then((summary) => console.log("Seed complete:", summary))
    .catch((e) => {
      console.error(e instanceof Error ? e.message : e);
      process.exit(1);
    });
}
