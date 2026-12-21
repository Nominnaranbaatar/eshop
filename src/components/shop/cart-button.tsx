import Link from "next/link";
import { ShoppingBagIcon } from "lucide-react";
import { mn } from "@/lib/i18n/mn";
import { getCartCount } from "@/server/cart";

export function CartLink({ count }: { count: number | null }) {
  return (
    <Link
      href="/cart"
      prefetch={false}
      aria-label={count === null ? mn.cart.title : mn.cart.open(count)}
      className="relative inline-flex size-9 items-center justify-center rounded-full hover:bg-muted"
    >
      <ShoppingBagIcon className="size-5" />
      {count !== null && count > 0 && (
        <span
          data-testid="cart-count"
          className="absolute -top-0.5 -right-0.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-caramel px-1 text-[10px] font-semibold text-primary-foreground tabular-nums"
        >
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}

/** Dynamic hole inside the static header (reads cookies). Wrap in <Suspense>. */
export async function CartButton() {
  const count = await getCartCount();
  return <CartLink count={count} />;
}
