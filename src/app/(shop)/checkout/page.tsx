import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CheckoutForm, type CheckoutLine } from "@/components/shop/checkout-form";
import { requireUser } from "@/lib/auth/session";
import { purchasableQty } from "@/lib/cart/totals";
import { colorLabel } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { getCurrentCart } from "@/server/cart";
import { getLastAddress } from "@/server/orders/view";

export const metadata: Metadata = { title: mn.checkout.title, robots: { index: false } };

export default function CheckoutPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
      <div className="mb-8 flex items-baseline justify-between gap-4">
        <h1 className="text-4xl tracking-tight">{mn.checkout.title}</h1>
        <Link href="/cart" className="text-sm underline-offset-4 hover:underline">
          {mn.checkout.editCart}
        </Link>
      </div>
      <Suspense fallback={<div className="h-[600px] animate-pulse rounded-3xl bg-muted" aria-busy="true" />}>
        <CheckoutContents />
      </Suspense>
    </main>
  );
}

async function CheckoutContents() {
  const user = await requireUser("/checkout");
  const [cart, last] = await Promise.all([getCurrentCart(), getLastAddress(user.id)]);
  const lines: CheckoutLine[] = cart
    .map((l) => ({
      variantId: l.variantId,
      name: l.name,
      options: [colorLabel(l.color, mn.colors), l.size].filter(Boolean).join(" · "),
      qty: purchasableQty(l),
      priceMnt: l.priceMnt,
    }))
    .filter((l) => l.qty > 0);
  if (lines.length === 0) redirect("/cart");

  return <CheckoutForm lines={lines} email={user.email} defaults={last} />;
}
