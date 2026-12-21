import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { ListRemoveButton } from "@/components/shop/list-remove-button";
import { ProductCard, ProductGridSkeleton } from "@/components/shop/product-card";
import { requireUser } from "@/lib/auth/session";
import { mn } from "@/lib/i18n/mn";
import { cn } from "@/lib/utils";
import { getProductCardsByIds } from "@/server/catalog";
import { getWishlistIds } from "@/server/lists";

export const metadata: Metadata = { title: mn.wishlist.title, robots: { index: false } };

export default function WishlistPage() {
  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-10 sm:px-6">
      <h1 className="mb-8 text-4xl tracking-tight">{mn.wishlist.title}</h1>
      <Suspense fallback={<ProductGridSkeleton count={3} />}>
        <Wishlist />
      </Suspense>
    </main>
  );
}

async function Wishlist() {
  const user = await requireUser("/wishlist");
  const products = await getProductCardsByIds(await getWishlistIds(user.id));

  if (products.length === 0) {
    return (
      <div className="rounded-3xl border border-dashed px-6 py-20 text-center">
        <h2 className="text-2xl">{mn.wishlist.emptyTitle}</h2>
        <p className="mt-2 text-muted-foreground">{mn.wishlist.emptyBody}</p>
        <Link href="/products" className={cn(buttonVariants(), "mt-6 h-10 rounded-full px-6")}>
          {mn.cart.continue}
        </Link>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 lg:grid-cols-3">
      {products.map((p) => (
        <div key={p.id} className="relative" data-testid="wishlist-item">
          <ProductCard product={p} />
          <div className="absolute top-3 right-3">
            <ListRemoveButton productId={p.id} list="wishlist" label={mn.wishlist.remove} />
          </div>
        </div>
      ))}
    </div>
  );
}
