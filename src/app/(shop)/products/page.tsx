import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CatalogFilters, CatalogSort, Pagination } from "@/components/shop/catalog-controls";
import { ProductGrid, ProductGridSkeleton } from "@/components/shop/product-card";
import { parseCatalogQuery } from "@/lib/catalog/query";
import { mn } from "@/lib/i18n/mn";
import { getCategories, listProducts } from "@/server/catalog";

export const metadata: Metadata = {
  title: mn.catalog.title,
  description: "Тавилга, гэрэлтүүлэг, керамик, нэхмэл, ноосон хувцас, аксессуар.",
  alternates: { canonical: "/products" },
};

export default function ProductsPage({ searchParams }: PageProps<"/products">) {
  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-10 sm:px-6">
      <Suspense fallback={<CatalogFallback />}>
        <Catalog searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

function CatalogFallback() {
  return (
    <div className="space-y-8">
      <h1 className="text-4xl tracking-tight">{mn.catalog.title}</h1>
      <div className="h-8 w-2/3 animate-pulse rounded-full bg-muted" />
      <ProductGridSkeleton />
    </div>
  );
}

async function Catalog({ searchParams }: Pick<PageProps<"/products">, "searchParams">) {
  const query = parseCatalogQuery(await searchParams);
  const [categories, result] = await Promise.all([getCategories(), listProducts(query)]);
  const category = categories.find((c) => c.slug === query.category);
  const title = query.q ? mn.catalog.searchTitle(query.q) : (category?.name ?? mn.catalog.title);

  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <h1 className="text-4xl tracking-tight">{title}</h1>
        {category && !query.q && <p className="text-muted-foreground">{category.description}</p>}
      </header>

      <CatalogFilters query={query} categories={categories} />

      <div className="flex items-center justify-between gap-4 border-b pb-4">
        <p className="text-sm text-muted-foreground tabular-nums" aria-live="polite">
          {mn.catalog.count(result.total)}
        </p>
        <CatalogSort query={query} />
      </div>

      {result.items.length > 0 ? (
        <ProductGrid products={result.items} priorityCount={3} />
      ) : (
        <div className="rounded-3xl border border-dashed px-6 py-20 text-center">
          <h2 className="text-2xl">{mn.catalog.emptyTitle}</h2>
          <p className="mt-2 text-muted-foreground">{mn.catalog.emptyBody}</p>
          <Link href="/products" className="mt-6 inline-block text-sm underline underline-offset-4">
            {mn.catalog.clear}
          </Link>
        </div>
      )}

      <Pagination query={query} pageCount={result.pageCount} />
    </div>
  );
}
