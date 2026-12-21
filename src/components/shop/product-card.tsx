import Image from "next/image";
import Link from "next/link";
import { StarIcon } from "lucide-react";
import { colorLabel, formatMnt } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { cn } from "@/lib/utils";
import type { ProductCardData } from "@/server/catalog";

export function Price({
  min,
  max,
  compareAt,
  className,
}: {
  min: number;
  max?: number;
  compareAt?: number | null;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-baseline gap-2 tabular-nums", className)}>
      <span>{max !== undefined && max > min ? mn.product.from(formatMnt(min)) : formatMnt(min)}</span>
      {compareAt ? (
        <s className="text-sm text-muted-foreground" aria-label={`${mn.product.sale}: ${formatMnt(compareAt)}`}>
          {formatMnt(compareAt)}
        </s>
      ) : null}
    </span>
  );
}

export function RatingStars({ value, count, className }: { value: number; count?: number; className?: string }) {
  const rounded = Math.round(value * 2) / 2;
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs text-muted-foreground", className)}>
      <span className="inline-flex" role="img" aria-label={mn.product.rating(value.toFixed(1))}>
        {[1, 2, 3, 4, 5].map((i) => (
          <StarIcon
            key={i}
            aria-hidden="true"
            className={cn(
              "size-3.5",
              i <= rounded ? "fill-caramel text-caramel" : i - 0.5 === rounded ? "fill-caramel/50 text-caramel" : "text-border",
            )}
          />
        ))}
      </span>
      {count !== undefined && <span className="tabular-nums">({count})</span>}
    </span>
  );
}

const SIZES = {
  3: "(min-width: 1024px) 30vw, (min-width: 640px) 45vw, 50vw",
  4: "(min-width: 1024px) 23vw, (min-width: 640px) 45vw, 50vw",
} as const;

export function ProductCard({ product, priority = false, columns = 3 }: { product: ProductCardData; priority?: boolean; columns?: 3 | 4 }) {
  const p = product;
  const hover = p.hoverImage && p.inStock ? p.hoverImage : null;
  return (
    <article className="group relative">
      <Link href={`/products/${p.slug}`} className="block">
        <div className="relative aspect-4/5 overflow-hidden rounded-2xl bg-muted">
          {p.image && (
            <Image
              src={p.image}
              alt={p.imageAlt}
              fill
              priority={priority}
              sizes={SIZES[columns]}
              className={cn(
                "object-cover transition-[transform,opacity] duration-700 ease-out group-hover:scale-[1.03]",
                hover && "group-hover:opacity-0",
                !p.inStock && "opacity-60",
              )}
            />
          )}
          {hover && (
            <Image
              src={hover}
              alt=""
              fill
              sizes={SIZES[columns]}
              className="object-cover opacity-0 transition-opacity duration-700 ease-out group-hover:opacity-100"
            />
          )}
          <div className="absolute top-3 left-3 flex gap-1.5">
            {!p.inStock && (
              <span className="rounded-full bg-background/90 px-2.5 py-1 text-xs font-medium">{mn.product.soldOut}</span>
            )}
            {p.inStock && p.compareAt && (
              <span className="rounded-full bg-caramel px-2.5 py-1 text-xs font-medium text-primary-foreground">
                {mn.product.sale}
              </span>
            )}
          </div>
        </div>
        <div className="mt-3 space-y-1">
          <p className="text-xs text-muted-foreground">{p.categoryName}</p>
          <h3 className="font-sans text-sm leading-snug font-medium">{p.name}</h3>
          <Price min={p.minPrice} max={p.maxPrice} compareAt={p.compareAt} className="text-sm" />
        </div>
      </Link>
      <div className="mt-2 flex items-center justify-between gap-2">
        {p.ratingCount > 0 ? <RatingStars value={p.ratingAvg} count={p.ratingCount} /> : <span />}
        {p.colors.length > 1 && (
          <ul className="flex gap-1" aria-label={mn.product.color}>
            {p.colors.slice(0, 4).map((c) => (
              <li
                key={c.name}
                title={colorLabel(c.name, mn.colors)}
                className="size-3 rounded-full ring-1 ring-border"
                style={{ backgroundColor: c.hex }}
              />
            ))}
          </ul>
        )}
      </div>
    </article>
  );
}

export function ProductGrid({
  products,
  priorityCount = 0,
  columns = 3,
}: {
  products: ProductCardData[];
  priorityCount?: number;
  /** Desktop columns; 4 for full-width rows (home), 3 next to the catalog filters. */
  columns?: 3 | 4;
}) {
  return (
    <div className={cn("grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6", columns === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3")}>
      {products.map((p, i) => (
        <ProductCard key={p.id} product={p} priority={i < priorityCount} columns={columns} />
      ))}
    </div>
  );
}

export function ProductGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 lg:grid-cols-3" aria-busy="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="space-y-3">
          <div className="aspect-4/5 animate-pulse rounded-2xl bg-muted" />
          <div className="h-3 w-1/3 animate-pulse rounded bg-muted" />
          <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
        </div>
      ))}
    </div>
  );
}
