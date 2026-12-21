"use client";

import { useTransition } from "react";
import { XIcon } from "lucide-react";
import { toast } from "sonner";
import { mn } from "@/lib/i18n/mn";
import { toggleCompareAction, toggleWishlistAction } from "@/server/actions/lists";

/** Removes a product from the wishlist or compare list (the page refreshes via the action). */
export function ListRemoveButton({ productId, list, label }: { productId: number; list: "wishlist" | "compare"; label: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const action = list === "wishlist" ? toggleWishlistAction : toggleCompareAction;
          try {
            const res = await action({ productId });
            if (!res.ok) toast.error(res.error);
          } catch {
            toast.error(mn.cart.errors.generic);
          }
        })
      }
      className="inline-flex size-8 items-center justify-center rounded-full bg-background/90 shadow-sm hover:bg-background disabled:opacity-50"
    >
      <XIcon className="size-4" />
    </button>
  );
}
