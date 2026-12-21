import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { SortSelect } from "@/components/shop/sort-select";
import { activePriceBucket, catalogHref, PRICE_BUCKETS, SORTS, type CatalogQuery } from "@/lib/catalog/query";
import { formatMnt } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { cn } from "@/lib/utils";
import type { Category } from "@/server/catalog";

function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      scroll={false}
      className={cn(
        "inline-flex h-8 shrink-0 items-center rounded-full border px-3.5 text-sm whitespace-nowrap transition-colors",
        active ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted",
      )}
    >
      {children}
    </Link>
  );
}

function bucketLabel(id: (typeof PRICE_BUCKETS)[number]["id"]) {
  const [under, mid, high] = PRICE_BUCKETS;
  switch (id) {
    case "under":
      return mn.catalog.priceBuckets.under(formatMnt(under.max));
    case "mid":
      return mn.catalog.priceBuckets.mid(formatMnt(mid.min), formatMnt(mid.max));
    case "high":
      return mn.catalog.priceBuckets.high(formatMnt(high.min));
  }
}

/** Link-based filters: work without JS, and the URL is the single source of truth. */
export function CatalogFilters({ query, categories }: { query: CatalogQuery; categories: Category[] }) {
  const bucket = activePriceBucket(query);
  const hasFilters =
    query.category !== null || query.minPrice !== null || query.maxPrice !== null || query.inStock || query.q !== null;

  return (
    <div className="space-y-3">
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" aria-label={mn.catalog.category}>
        <Chip href={catalogHref(query, { category: null })} active={query.category === null}>
          {mn.catalog.allCategories}
        </Chip>
        {categories.map((c) => (
          <Chip key={c.slug} href={catalogHref(query, { category: c.slug })} active={query.category === c.slug}>
            {c.name}
          </Chip>
        ))}
      </div>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" aria-label={mn.catalog.price}>
        {PRICE_BUCKETS.map((b) => {
          const active = bucket === b.id;
          return (
            <Chip
              key={b.id}
              href={catalogHref(query, active ? { minPrice: null, maxPrice: null } : { minPrice: b.min, maxPrice: b.max })}
              active={active}
            >
              {bucketLabel(b.id)}
            </Chip>
          );
        })}
        <Chip href={catalogHref(query, { inStock: !query.inStock })} active={query.inStock}>
          {mn.catalog.inStock}
        </Chip>
        {hasFilters && (
          <Link
            href="/products"
            scroll={false}
            className="inline-flex h-8 shrink-0 items-center px-2 text-sm text-muted-foreground underline-offset-4 hover:underline"
          >
            {mn.catalog.clear}
          </Link>
        )}
      </div>
    </div>
  );
}

export function CatalogSort({ query }: { query: CatalogQuery }) {
  const options = SORTS.filter((s) => s !== "relevance" || query.q).map((s) => ({
    value: s,
    label: mn.catalog.sorts[s],
    href: catalogHref(query, { sort: s }),
  }));
  return <SortSelect value={query.sort} options={options} />;
}

export function Pagination({ query, pageCount }: { query: CatalogQuery; pageCount: number }) {
  if (pageCount <= 1) return null;
  const prev = query.page > 1 ? catalogHref(query, { page: query.page - 1 }) : null;
  const next = query.page < pageCount ? catalogHref(query, { page: query.page + 1 }) : null;
  const linkCls = "inline-flex h-9 items-center gap-1 rounded-full border bg-card px-4 text-sm hover:bg-muted";
  const disabledCls = "pointer-events-none opacity-40";

  return (
    <nav className="flex items-center justify-center gap-3" aria-label="Хуудаслалт">
      {prev ? (
        <Link href={prev} rel="prev" className={linkCls}>
          <ChevronLeftIcon className="size-4" />
          {mn.catalog.prev}
        </Link>
      ) : (
        <span className={cn(linkCls, disabledCls)} aria-disabled="true">
          <ChevronLeftIcon className="size-4" />
          {mn.catalog.prev}
        </span>
      )}
      <span className="text-sm text-muted-foreground tabular-nums">{mn.catalog.pageOf(query.page, pageCount)}</span>
      {next ? (
        <Link href={next} rel="next" className={linkCls}>
          {mn.catalog.next}
          <ChevronRightIcon className="size-4" />
        </Link>
      ) : (
        <span className={cn(linkCls, disabledCls)} aria-disabled="true">
          {mn.catalog.next}
          <ChevronRightIcon className="size-4" />
        </span>
      )}
    </nav>
  );
}
