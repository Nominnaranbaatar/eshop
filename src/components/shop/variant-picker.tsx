"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Price } from "@/components/shop/product-card";
import { QtyStepper } from "@/components/shop/qty-stepper";
import { maxQtyFor } from "@/lib/cart/totals";
import { addToCartAction } from "@/server/actions/cart";
import {
  findVariant,
  initialVariant,
  selectColor,
  sizeAvailable,
  stockState,
  variantOptions,
  type VariantLike,
} from "@/lib/catalog/variants";
import { colorLabel } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { cn } from "@/lib/utils";

type Props = {
  variants: VariantLike[];
  colors: { name: string; hex: string }[];
};

export function VariantPicker({ variants, colors }: Props) {
  const options = variantOptions(variants);
  const [selected, setSelected] = useState(() => initialVariant(variants));
  const color = selected?.color ?? null;
  const size = selected?.size ?? null;
  const stock = stockState(selected);
  const hexOf = (name: string) => colors.find((c) => c.name === name)?.hex ?? "#ccc";
  const router = useRouter();
  const [qty, setQty] = useState(1);
  const [pending, startTransition] = useTransition();
  const max = maxQtyFor(selected?.stock ?? 0);

  function choose(v: typeof selected) {
    setSelected(v);
    setQty(1);
  }

  function addToCart() {
    if (!selected) return;
    startTransition(async () => {
      try {
        const res = await addToCartAction({ variantId: selected.id, qty: Math.min(qty, max) });
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        toast.success(mn.cart.added, { action: { label: mn.cart.view, onClick: () => router.push("/cart") } });
        // The first add may create the guest cookie; refetch so the header badge sees it.
        router.refresh();
      } catch {
        toast.error(mn.cart.errors.generic);
      }
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex items-baseline gap-3">
        <Price min={selected?.priceMnt ?? 0} compareAt={selected?.compareAtMnt} className="text-2xl" />
        <span className="text-xs text-muted-foreground">{mn.product.vatIncluded}</span>
      </div>

      {options.colors.length > 0 && (
        <fieldset>
          <legend className="mb-3 text-sm">
            {mn.product.color}: <span className="text-muted-foreground">{colorLabel(color, mn.colors)}</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {options.colors.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={c === color}
                aria-label={colorLabel(c, mn.colors)}
                title={colorLabel(c, mn.colors)}
                onClick={() => choose(selectColor(variants, c, size))}
                className={cn(
                  "size-9 rounded-full ring-1 ring-border ring-offset-2 ring-offset-background transition",
                  c === color && "ring-2 ring-primary",
                )}
                style={{ backgroundColor: hexOf(c) }}
              />
            ))}
          </div>
        </fieldset>
      )}

      {options.sizes.length > 0 && (
        <fieldset>
          <legend className="mb-3 text-sm">{mn.product.size}</legend>
          <div className="flex flex-wrap gap-2">
            {options.sizes.map((s) => {
              const available = sizeAvailable(variants, color, s);
              const exists = findVariant(variants, color, s) !== null;
              return (
                <button
                  key={s}
                  type="button"
                  disabled={!exists}
                  aria-pressed={s === size}
                  onClick={() => choose(findVariant(variants, color, s))}
                  className={cn(
                    "h-10 min-w-12 rounded-full border px-4 text-sm transition disabled:opacity-30",
                    s === size ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted",
                    !available && "line-through decoration-1",
                  )}
                >
                  {s}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      <p
        className={cn(
          "text-sm",
          stock.kind === "out" ? "text-destructive" : stock.kind === "low" ? "text-caramel" : "text-muted-foreground",
        )}
        aria-live="polite"
      >
        {stock.kind === "out" ? mn.product.outOfStock : stock.kind === "low" ? mn.product.lowStock(stock.left) : mn.product.inStock}
      </p>

      <div className="flex gap-3">
        <QtyStepper value={Math.min(qty, Math.max(1, max))} max={Math.max(1, max)} onChange={setQty} disabled={max === 0} className="h-12" />
        <Button className="h-12 flex-1 rounded-full text-base" disabled={max === 0 || pending} onClick={addToCart}>
          {mn.product.addToCart}
        </Button>
      </div>
    </div>
  );
}
