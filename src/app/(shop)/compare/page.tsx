import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { ListRemoveButton } from "@/components/shop/list-remove-button";
import { Price, RatingStars } from "@/components/shop/product-card";
import { colorLabel } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { cn } from "@/lib/utils";
import { clearCompareAction } from "@/server/actions/lists";
import { getProduct, getProductCardsByIds } from "@/server/catalog";
import { getCompareIds } from "@/server/lists";

export const metadata: Metadata = { title: mn.compare.title, robots: { index: false } };

export default function ComparePage() {
  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-10 sm:px-6">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-3xl bg-muted" />}>
        <Compare />
      </Suspense>
    </main>
  );
}

async function Compare() {
  const cards = await getProductCardsByIds(await getCompareIds());
  const details = await Promise.all(cards.map((c) => getProduct(c.slug)));
  const items = cards.map((card, i) => ({ card, detail: details[i] })).filter((x) => x.detail !== null);

  if (items.length === 0) {
    return (
      <>
        <h1 className="mb-8 text-4xl tracking-tight">{mn.compare.title}</h1>
        <div className="rounded-3xl border border-dashed px-6 py-20 text-center">
          <h2 className="text-2xl">{mn.compare.emptyTitle}</h2>
          <p className="mt-2 text-muted-foreground">{mn.compare.emptyBody}</p>
          <Link href="/products" className={cn(buttonVariants(), "mt-6 h-10 rounded-full px-6")}>
            {mn.cart.continue}
          </Link>
        </div>
      </>
    );
  }

  // Union of spec labels, in first-seen order.
  const specLabels = [...new Set(items.flatMap((x) => x.detail!.specs.map(([label]) => label)))];
  const specOf = (i: number, label: string) => items[i]!.detail!.specs.find(([l]) => l === label)?.[1] ?? "—";
  const uniq = (xs: (string | null)[]) => [...new Set(xs.filter((x): x is string => !!x))];

  const rows: { label: string; cells: React.ReactNode[] }[] = [
    {
      label: mn.compare.rows.price,
      cells: items.map(({ card }) => <Price key={card.id} min={card.minPrice} max={card.maxPrice} compareAt={card.compareAt} />),
    },
    {
      label: mn.compare.rows.rating,
      cells: items.map(({ card }) =>
        card.ratingCount > 0 ? <RatingStars key={card.id} value={card.ratingAvg} count={card.ratingCount} /> : "—",
      ),
    },
    { label: mn.compare.rows.category, cells: items.map(({ card }) => card.categoryName) },
    {
      label: mn.compare.rows.colors,
      cells: items.map(({ detail }) => uniq(detail!.variants.map((v) => v.color)).map((c) => colorLabel(c, mn.colors)).join(", ") || "—"),
    },
    {
      label: mn.compare.rows.sizes,
      cells: items.map(({ detail }) => uniq(detail!.variants.map((v) => v.size)).join(", ") || "—"),
    },
    {
      label: mn.compare.rows.availability,
      cells: items.map(({ card }) => (card.inStock ? mn.compare.yes : mn.compare.no)),
    },
    ...specLabels.map((label) => ({ label, cells: items.map((_, i) => specOf(i, label)) })),
  ].filter((row) => row.cells.some((c) => c !== "—")); // drop rows with nothing to compare

  return (
    <>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-4xl tracking-tight">{mn.compare.title}</h1>
        <form action={clearCompareAction}>
          <button type="submit" className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
            {mn.compare.clear}
          </button>
        </form>
      </div>
      <div className="-mx-4 overflow-x-auto px-4">
        <table className="w-full min-w-[640px] table-fixed border-collapse text-sm">
          <thead>
            <tr>
              <th className="w-36 p-0" />
              {items.map(({ card }) => (
                <th key={card.id} scope="col" className="p-3 text-left align-top font-normal">
                  <div className="relative">
                    <Link href={`/products/${card.slug}`} className="block space-y-2">
                      <div className="relative aspect-4/5 max-w-52 overflow-hidden rounded-2xl bg-muted">
                        {card.image && <Image src={card.image} alt={card.imageAlt} fill sizes="240px" className="object-cover" />}
                      </div>
                      <span className="block font-medium">{card.name}</span>
                    </Link>
                    <div className="absolute top-2 left-2">
                      <ListRemoveButton productId={card.id} list="compare" label={mn.compare.remove} />
                    </div>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={`${i}-${row.label}`} className="border-t">
                <th scope="row" className="p-3 text-left align-top font-normal text-muted-foreground">
                  {row.label}
                </th>
                {row.cells.map((cell, j) => (
                  <td key={j} className="p-3 align-top">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
