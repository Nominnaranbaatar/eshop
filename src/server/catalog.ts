import "server-only";
import { and, asc, desc, eq, ne, sql, type SQL } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { db, schema } from "@/db";
import { PAGE_SIZE } from "@/lib/config";
import { toPrefixTsquery, type CatalogQuery } from "@/lib/catalog/query";
import type { ProductColor, ProductSpec } from "@/db/schema";

/**
 * Public catalog reads. Everything here is shared across visitors (no user data), so it is
 * cached with `use cache` and tagged `products`; admin mutations call updateTag("products").
 */

export const CATALOG_TAG = "products";
export const productTag = (slug: string) => `product:${slug}`;

/** Trigram threshold for typo tolerance (default 0.6 is too strict for short Mongolian words). */
const TRGM_THRESHOLD = 0.3;

export type Category = { id: number; slug: string; name: string; description: string; imageUrl: string | null };

export type ProductCardData = {
  id: number;
  slug: string;
  name: string;
  categorySlug: string;
  categoryName: string;
  minPrice: number;
  maxPrice: number;
  compareAt: number | null;
  image: string | null;
  imageAlt: string;
  /** Second photo, shown on hover (e.g. the item in a room). */
  hoverImage: string | null;
  ratingAvg: number;
  ratingCount: number;
  inStock: boolean;
  colors: { name: string; hex: string }[];
};

export type CatalogPage = { items: ProductCardData[]; total: number; page: number; pageCount: number };

export async function getCategories(): Promise<Category[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG);
  return db()
    .select({
      id: schema.categories.id,
      slug: schema.categories.slug,
      name: schema.categories.name,
      description: schema.categories.description,
      imageUrl: schema.categories.imageUrl,
    })
    .from(schema.categories)
    .orderBy(asc(schema.categories.position), asc(schema.categories.id));
}

type CardRow = {
  id: number;
  slug: string;
  name: string;
  colors: ProductColor[];
  rating_avg: number;
  rating_count: number;
  cat_slug: string;
  cat_name: string;
  min_price: number;
  max_price: number;
  compare_at: number | null;
  total_stock: string | number;
  image: string | null;
  image_alt: string | null;
  image2: string | null;
};

function toCard(r: CardRow): ProductCardData {
  const minPrice = Number(r.min_price);
  const compareAt = r.compare_at === null ? null : Number(r.compare_at);
  return {
    id: Number(r.id),
    slug: r.slug,
    name: r.name,
    categorySlug: r.cat_slug,
    categoryName: r.cat_name,
    minPrice,
    maxPrice: Number(r.max_price),
    compareAt: compareAt !== null && compareAt > minPrice ? compareAt : null,
    image: r.image,
    imageAlt: r.image_alt ?? r.name,
    hoverImage: r.image2,
    ratingAvg: Number(r.rating_avg),
    ratingCount: Number(r.rating_count),
    inStock: Number(r.total_stock) > 0,
    colors: (r.colors ?? []).map((c) => ({ name: c.name, hex: c.hex })),
  };
}

const ORDER_BY = {
  featured: sql`p.position asc, p.id asc`,
  newest: sql`p.created_at desc, p.id desc`,
  "price-asc": sql`v.min_price asc, p.id asc`,
  "price-desc": sql`v.min_price desc, p.id asc`,
  rating: sql`p.rating_avg desc, p.rating_count desc, p.id asc`,
  relevance: sql`rank desc, p.position asc, p.id asc`,
} as const;

const CARD_COLUMNS = sql`p.id, p.slug, p.name, p.colors, p.rating_avg, p.rating_count,
  c.slug as cat_slug, c.name as cat_name,
  v.min_price, v.max_price, v.compare_at, v.total_stock,
  img.url as image, img.alt as image_alt, img2.url as image2`;

function cardsFrom(whereSql: SQL) {
  return sql`
    from products p
    join categories c on c.id = p.category_id
    join (
      select product_id, min(price_mnt) as min_price, max(price_mnt) as max_price,
             max(compare_at_mnt) as compare_at, sum(stock) as total_stock
      from product_variants group by product_id
    ) v on v.product_id = p.id
    left join lateral (
      select url, alt from product_media m
      where m.product_id = p.id and m.type = 'image'
      order by m.position asc limit 1
    ) img on true
    left join lateral (
      select url from product_media m
      where m.product_id = p.id and m.type = 'image'
      order by m.position asc offset 1 limit 1
    ) img2 on true
    where ${whereSql}`;
}

/** Cards for explicit ids (wishlist, compare), returned in the given order; inactive ones dropped. */
export async function getProductCardsByIds(ids: number[]): Promise<ProductCardData[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG);
  const clean = [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))].slice(0, 100);
  if (clean.length === 0) return [];
  const idList = sql.join(
    clean.map((id) => sql`${id}`),
    sql`, `,
  );
  const { rows } = await db().execute(
    sql`select ${CARD_COLUMNS} ${cardsFrom(sql`p.status = 'active' and p.id in (${idList})`)}`,
  );
  const byId = new Map((rows as CardRow[]).map((r) => [Number(r.id), toCard(r)]));
  return clean.map((id) => byId.get(id)).filter((c): c is ProductCardData => c !== undefined);
}

/** Filtered, sorted, paginated listing. All inputs are already validated by parseCatalogQuery. */
export async function listProducts(query: CatalogQuery, pageSize: number = PAGE_SIZE): Promise<CatalogPage> {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG);

  const tsq = toPrefixTsquery(query.q);
  const where = [sql`p.status = 'active'`];
  if (query.q) {
    const fts = tsq ? sql`p.search_tsv @@ to_tsquery('simple', ${tsq})` : sql`false`;
    where.push(sql`(${fts} or word_similarity(${query.q}, p.name) >= ${TRGM_THRESHOLD})`);
  }
  if (query.category) where.push(sql`c.slug = ${query.category}`);
  if (query.minPrice !== null) where.push(sql`v.min_price >= ${query.minPrice}`);
  if (query.maxPrice !== null) where.push(sql`v.min_price <= ${query.maxPrice}`);
  if (query.inStock) where.push(sql`v.total_stock > 0`);
  const whereSql = sql.join(where, sql` and `);

  const rank = query.q
    ? sql`(${tsq ? sql`ts_rank(p.search_tsv, to_tsquery('simple', ${tsq}))` : sql`0`} + word_similarity(${query.q}, p.name))`
    : sql`0`;

  const from = cardsFrom(whereSql);

  const offset = (query.page - 1) * pageSize;
  const [rows, count] = await Promise.all([
    db().execute(sql`
      select ${CARD_COLUMNS}, ${rank} as rank
      ${from}
      order by ${ORDER_BY[query.sort]}
      limit ${pageSize} offset ${offset}`),
    db().execute(sql`select count(*)::int as n ${from}`),
  ]);

  const total = Number((count.rows[0] as { n: number } | undefined)?.n ?? 0);
  return {
    items: (rows.rows as CardRow[]).map(toCard),
    total,
    page: query.page,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export type ProductDetail = {
  id: number;
  slug: string;
  name: string;
  description: string;
  highlights: string[];
  brand: string;
  specs: ProductSpec[];
  colors: ProductColor[];
  ratingAvg: number;
  ratingCount: number;
  seoTitle: string | null;
  seoDescription: string | null;
  category: { id: number; slug: string; name: string };
  variants: {
    id: number;
    sku: string;
    color: string | null;
    size: string | null;
    priceMnt: number;
    compareAtMnt: number | null;
    stock: number;
    lowStockThreshold: number;
  }[];
  media: { url: string; alt: string; type: "image" | "video" }[];
};

/** Active product by slug, or null (draft/archived/unknown all look the same to visitors). */
export async function getProduct(slug: string): Promise<ProductDetail | null> {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG, productTag(slug));

  const [p] = await db()
    .select({
      id: schema.products.id,
      slug: schema.products.slug,
      name: schema.products.name,
      description: schema.products.description,
      highlights: schema.products.highlights,
      brand: schema.products.brand,
      specs: schema.products.specs,
      colors: schema.products.colors,
      ratingAvg: schema.products.ratingAvg,
      ratingCount: schema.products.ratingCount,
      seoTitle: schema.products.seoTitle,
      seoDescription: schema.products.seoDescription,
      category: { id: schema.categories.id, slug: schema.categories.slug, name: schema.categories.name },
    })
    .from(schema.products)
    .innerJoin(schema.categories, eq(schema.categories.id, schema.products.categoryId))
    .where(and(eq(schema.products.slug, slug), eq(schema.products.status, "active")))
    .limit(1);
  if (!p) return null;

  const [variants, media] = await Promise.all([
    db()
      .select({
        id: schema.productVariants.id,
        sku: schema.productVariants.sku,
        color: schema.productVariants.color,
        size: schema.productVariants.size,
        priceMnt: schema.productVariants.priceMnt,
        compareAtMnt: schema.productVariants.compareAtMnt,
        stock: schema.productVariants.stock,
        lowStockThreshold: schema.productVariants.lowStockThreshold,
      })
      .from(schema.productVariants)
      .where(eq(schema.productVariants.productId, p.id))
      .orderBy(asc(schema.productVariants.position), asc(schema.productVariants.id)),
    db()
      .select({ url: schema.productMedia.url, alt: schema.productMedia.alt, type: schema.productMedia.type })
      .from(schema.productMedia)
      .where(eq(schema.productMedia.productId, p.id))
      .orderBy(asc(schema.productMedia.position), asc(schema.productMedia.id)),
  ]);
  if (variants.length === 0) return null;

  return { ...p, variants, media };
}

export type Review = {
  id: number;
  authorName: string;
  rating: number;
  title: string;
  body: string;
  createdAt: Date;
};

export async function getProductReviews(productId: number, limit = 10): Promise<Review[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG, `reviews:${productId}`);
  return db()
    .select({
      id: schema.reviews.id,
      authorName: schema.reviews.authorName,
      rating: schema.reviews.rating,
      title: schema.reviews.title,
      body: schema.reviews.body,
      createdAt: schema.reviews.createdAt,
    })
    .from(schema.reviews)
    .where(eq(schema.reviews.productId, productId))
    .orderBy(desc(schema.reviews.createdAt), desc(schema.reviews.id))
    .limit(limit);
}

/** Same-category products for "You may also like". */
export async function getRelatedProducts(categorySlug: string, excludeSlug: string, limit = 4) {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG);
  const page = await listProducts(
    { q: null, category: categorySlug, sort: "featured", minPrice: null, maxPrice: null, inStock: false, page: 1 },
    limit + 1,
  );
  let items = page.items.filter((p) => p.slug !== excludeSlug);
  if (items.length < limit) {
    // Top up from the whole catalog so the row is never sparse.
    const more = await listProducts(
      { q: null, category: null, sort: "rating", minPrice: null, maxPrice: null, inStock: true, page: 1 },
      limit + items.length + 1,
    );
    const seen = new Set([excludeSlug, ...items.map((p) => p.slug)]);
    items = [...items, ...more.items.filter((p) => !seen.has(p.slug))];
  }
  return items.slice(0, limit);
}

export async function getActiveProductSlugs(): Promise<string[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG);
  try {
    const rows = await db()
      .select({ slug: schema.products.slug })
      .from(schema.products)
      .where(and(eq(schema.products.status, "active"), ne(schema.products.slug, "")));
    return rows.map((r) => r.slug);
  } catch (error) {
    // Runs during `next build` (generateStaticParams), where Next hides the underlying cause.
    console.error(`[catalog] product slugs query failed: ${describeDbError(error)}`);
    throw error;
  }
}

/**
 * The driver-level reason behind a Drizzle "Failed query" (e.g. a missing table or a refused
 * connection), for build logs. Postgres/Neon messages carry no credentials; SQL params are omitted.
 */
export function describeDbError(error: unknown): string {
  const parts: string[] = [];
  let e: unknown = error;
  for (let depth = 0; e && depth < 5; depth++) {
    const { name, code, message } = e as { name?: string; code?: string; message?: string };
    const line = [name, code, message?.split("\n")[0]?.replace(/params:.*$/, "")].filter(Boolean).join(" ");
    if (line && !line.startsWith("Error Failed query")) parts.push(line);
    e = (e as { cause?: unknown }).cause;
  }
  const reasons = parts.join(" ← ");
  if (/does not exist/.test(reasons)) return `${reasons} — the database has no tables yet: run migrations (npm run db:migrate) against it.`;
  if (/ENOTFOUND|ECONNREFUSED|password authentication|Invalid URL|invalid connection/i.test(reasons)) {
    return `${reasons} — check the DATABASE_URL value in the deployment's environment variables.`;
  }
  return reasons || "unknown error";
}
