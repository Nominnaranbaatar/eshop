/**
 * Catalog URL state (pure, client- and server-safe).
 * Every filter lives in the URL so a reload / shared link restores the exact view.
 */
import { GIFTS_UNDER_MNT } from "@/lib/config";

export const SORTS = ["featured", "newest", "price-asc", "price-desc", "rating", "relevance"] as const;
export type Sort = (typeof SORTS)[number];

export type CatalogQuery = {
  q: string | null;
  category: string | null;
  sort: Sort;
  minPrice: number | null;
  maxPrice: number | null;
  inStock: boolean;
  page: number;
};

export type SearchParamsRecord = Record<string, string | string[] | undefined>;

export const MAX_QUERY_LENGTH = 100;
const MAX_PRICE = 100_000_000;
const MAX_PAGE = 1000;

/** Price presets shown as filter chips. `max` is inclusive. */
export const PRICE_BUCKETS = [
  { id: "under", min: null, max: GIFTS_UNDER_MNT },
  { id: "mid", min: GIFTS_UNDER_MNT, max: 500_000 },
  { id: "high", min: 500_000, max: null },
] as const;

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

function parseInt0(v: string | undefined, max: number): number | null {
  if (!v || !/^\d{1,9}$/.test(v)) return null;
  const n = Number(v);
  return n >= 0 && n <= max ? n : null;
}

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function defaultSort(q: string | null): Sort {
  return q ? "relevance" : "featured";
}

export function parseCatalogQuery(sp: SearchParamsRecord): CatalogQuery {
  const rawQ = (first(sp.q) ?? "").normalize("NFC").replace(/\s+/g, " ").trim().slice(0, MAX_QUERY_LENGTH);
  const q = rawQ.length > 0 ? rawQ : null;

  const rawCategory = first(sp.category);
  const category = rawCategory && rawCategory.length <= 60 && SLUG_RE.test(rawCategory) ? rawCategory : null;

  const rawSort = first(sp.sort);
  let sort: Sort = (SORTS as readonly string[]).includes(rawSort ?? "") ? (rawSort as Sort) : defaultSort(q);
  // "relevance" only makes sense with a search term.
  if (sort === "relevance" && !q) sort = "featured";

  let minPrice = parseInt0(first(sp.minPrice), MAX_PRICE);
  let maxPrice = parseInt0(first(sp.maxPrice), MAX_PRICE);
  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) [minPrice, maxPrice] = [maxPrice, minPrice];
  if (minPrice === 0) minPrice = null;

  const inStock = first(sp.inStock) === "1";
  const page = Math.max(1, parseInt0(first(sp.page), MAX_PAGE) ?? 1);

  return { q, category, sort, minPrice, maxPrice, inStock, page };
}

/** Build a canonical `/products` href. Any change other than `page` resets to page 1. */
export function catalogHref(base: CatalogQuery, patch: Partial<CatalogQuery> = {}): string {
  const next: CatalogQuery = { ...base, ...patch };
  if (!("page" in patch)) next.page = 1;
  if (next.sort === "relevance" && !next.q) next.sort = "featured";

  const params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  if (next.category) params.set("category", next.category);
  if (next.sort !== defaultSort(next.q)) params.set("sort", next.sort);
  if (next.minPrice !== null) params.set("minPrice", String(next.minPrice));
  if (next.maxPrice !== null) params.set("maxPrice", String(next.maxPrice));
  if (next.inStock) params.set("inStock", "1");
  if (next.page > 1) params.set("page", String(next.page));
  const qs = params.toString();
  return qs ? `/products?${qs}` : "/products";
}

export const EMPTY_QUERY: CatalogQuery = {
  q: null,
  category: null,
  sort: "featured",
  minPrice: null,
  maxPrice: null,
  inStock: false,
  page: 1,
};

/**
 * Mongolian has no Postgres stemmer, so each word becomes a prefix term: "ноос цамц" → "ноос:* & цамц:*".
 * Only letters/digits survive, which makes the result safe to pass to to_tsquery.
 */
export function toPrefixTsquery(q: string | null): string | null {
  if (!q) return null;
  const tokens = q
    .normalize("NFC")
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu);
  if (!tokens) return null;
  const terms = tokens.slice(0, 8).map((t) => `${t.slice(0, 32)}:*`);
  return terms.join(" & ");
}

export function activePriceBucket(q: CatalogQuery) {
  return PRICE_BUCKETS.find((b) => b.min === q.minPrice && b.max === q.maxPrice)?.id ?? null;
}
