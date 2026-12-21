"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { QtyStepper } from "@/components/shop/qty-stepper";
import { mn } from "@/lib/i18n/mn";
import { removeCartItemAction, setCartQtyAction } from "@/server/actions/cart";

export function CartLineControls({ variantId, qty, max }: { variantId: number; qty: number; max: number }) {
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<{ ok: boolean; error?: string }>) {
    startTransition(async () => {
      try {
        const res = await action();
        if (!res.ok && res.error) toast.error(res.error);
      } catch {
        toast.error(mn.cart.errors.generic);
      }
    });
  }

  return (
    <div className="flex items-center gap-3" aria-busy={pending}>
      {max > 0 && (
        <QtyStepper
          value={Math.min(qty, max)}
          max={max}
          disabled={pending}
          onChange={(next) => run(() => setCartQtyAction({ variantId, qty: next }))}
        />
      )}
      <button
        type="button"
        disabled={pending}
        onClick={() => run(() => removeCartItemAction({ variantId }))}
        className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline disabled:opacity-50"
      >
        {mn.cart.remove}
      </button>
    </div>
  );
}
