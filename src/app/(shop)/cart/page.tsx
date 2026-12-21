import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { CartLineControls } from "@/components/shop/cart-line-controls";
import { cartTotals, lineState, maxQtyFor, purchasableQty } from "@/lib/cart/totals";
import { colorLabel, formatMnt } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { cn } from "@/lib/utils";
import { getCurrentCart } from "@/server/cart";

export const metadata: Metadata = { title: mn.cart.title, robots: { index: false } };

export default function CartPage() {
  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-10 sm:px-6">
      <h1 className="mb-8 text-4xl tracking-tight">{mn.cart.title}</h1>
      <Suspense fallback={<CartSkeleton />}>
        <CartContents />
      </Suspense>
    </main>
  );
}

function CartSkeleton() {
  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_380px]" aria-busy="true">
      <div className="space-y-4">
        {[0, 1].map((i) => (
          <div key={i} className="h-32 animate-pulse rounded-2xl bg-muted" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-3xl bg-muted" />
    </div>
  );
}

async function CartContents() {
  const lines = await getCurrentCart();
  if (lines.length === 0) {
    return (
      <div className="rounded-3xl border border-dashed px-6 py-20 text-center">
        <h2 className="text-2xl">{mn.cart.emptyTitle}</h2>
        <p className="mt-2 text-muted-foreground">{mn.cart.emptyBody}</p>
        <Link href="/products" className={cn(buttonVariants(), "mt-6 h-10 rounded-full px-6")}>
          {mn.cart.continue}
        </Link>
      </div>
    );
  }

  const totals = cartTotals(lines);

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_380px]">
      <ul className="divide-y border-y">
        {lines.map((l) => {
          const state = lineState(l);
          const options = [colorLabel(l.color, mn.colors), l.size].filter(Boolean).join(" · ");
          return (
            <li key={l.variantId} className="flex gap-4 py-5" data-testid="cart-line">
              <Link href={`/products/${l.slug}`} className="relative aspect-4/5 w-24 shrink-0 overflow-hidden rounded-xl bg-muted sm:w-28">
                {l.image && <Image src={l.image} alt={l.name} fill sizes="112px" className="object-cover" />}
              </Link>
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="flex justify-between gap-4">
                  <div className="min-w-0">
                    <Link href={`/products/${l.slug}`} className="font-medium hover:underline">
                      {l.name}
                    </Link>
                    {options && <p className="text-sm text-muted-foreground">{options}</p>}
                    <p className="text-sm text-muted-foreground tabular-nums">{formatMnt(l.priceMnt)}</p>
                  </div>
                  <p className="shrink-0 font-medium tabular-nums">{formatMnt(purchasableQty(l) * l.priceMnt)}</p>
                </div>
                {state !== "ok" && (
                  <p className="text-sm text-destructive">
                    {state === "unavailable" ? mn.cart.unavailable : mn.cart.reduced(maxQtyFor(l.stock))}
                  </p>
                )}
                <div className="mt-auto">
                  <CartLineControls variantId={l.variantId} qty={l.qty} max={state === "unavailable" ? 0 : maxQtyFor(l.stock)} />
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <aside className="h-fit space-y-5 rounded-3xl border bg-card p-6 lg:sticky lg:top-28">
        <h2 className="font-sans text-lg font-medium">{mn.cart.summary}</h2>
        <div className="space-y-2">
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-caramel" style={{ width: `${Math.round(totals.freeShippingProgress * 100)}%` }} />
          </div>
          <p className="text-sm text-muted-foreground">
            {totals.freeShippingRemaining > 0
              ? mn.cart.freeShippingLeft(formatMnt(totals.freeShippingRemaining))
              : mn.cart.freeShippingReached}
          </p>
        </div>
        <dl className="flex items-baseline justify-between border-t pt-4">
          <dt>{mn.cart.subtotal}</dt>
          <dd className="text-xl font-medium tabular-nums" data-testid="cart-subtotal">
            {formatMnt(totals.subtotal)}
          </dd>
        </dl>
        <p className="text-xs text-muted-foreground">
          {mn.cart.vatNote} {mn.cart.shippingAtCheckout}
        </p>
        {lines.some((l) => lineState(l) !== "ok") ? (
          <p className="text-center text-sm text-destructive">{mn.cart.fixBeforeCheckout}</p>
        ) : null}
        <Link href="/checkout" prefetch={false} className={cn(buttonVariants(), "h-12 w-full rounded-full text-base")}>
          {mn.cart.checkout}
        </Link>
        <Link href="/products" className="block text-center text-sm underline-offset-4 hover:underline">
          {mn.cart.continue}
        </Link>
      </aside>
    </div>
  );
}
