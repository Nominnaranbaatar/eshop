"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { colorLabel } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { cn } from "@/lib/utils";
import type { InventoryRow } from "@/server/admin/queries";
import { setStockAction } from "@/server/actions/admin";

const t = mn.admin.inventory;

function StockCell({ row }: { row: InventoryRow }) {
  const [value, setValue] = useState(String(row.stock));
  const [saved, setSaved] = useState(row.stock);
  const [pending, start] = useTransition();
  const [invalid, setInvalid] = useState(false);

  const commit = () => {
    const n = Number(value);
    if (value.trim() === "" || !Number.isInteger(n) || n < 0) {
      setInvalid(true);
      toast.error(t.invalid);
      return;
    }
    setInvalid(false);
    if (n === saved) return;
    start(async () => {
      const r = await setStockAction({ variantId: row.variantId, stock: n });
      if (r.ok) {
        setSaved(n);
        toast.success(`${row.sku}: ${t.saved}`);
      } else {
        setValue(String(saved));
        toast.error(r.error);
      }
    });
  };

  return (
    <input
      type="number"
      min={0}
      inputMode="numeric"
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      aria-label={`${t.cols.stock}: ${row.sku}`}
      aria-invalid={invalid || undefined}
      disabled={pending}
      className={cn(
        "h-8 w-20 rounded-lg border border-input bg-transparent px-2 text-right tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive",
        saved <= row.threshold && "text-destructive",
      )}
    />
  );
}

export function InventoryTable({ rows }: { rows: InventoryRow[] }) {
  return (
    <div className="overflow-x-auto rounded-2xl border bg-card">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-muted-foreground">
          <tr className="border-b">
            <th className="px-4 py-3 font-normal">{t.cols.product}</th>
            <th className="px-4 py-3 font-normal">{t.cols.sku}</th>
            <th className="px-4 py-3 font-normal">{t.cols.options}</th>
            <th className="px-4 py-3 text-right font-normal">{t.cols.stock}</th>
            <th className="px-4 py-3 text-right font-normal">{t.cols.threshold}</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                {mn.admin.empty}
              </td>
            </tr>
          )}
          {rows.map((r) => (
            <tr key={r.variantId} className="border-b last:border-0" data-testid="inventory-row">
              <td className="px-4 py-2">
                <Link href={`/admin/products/${r.productId}`} className="hover:underline">
                  {r.name}
                </Link>
              </td>
              <td className="px-4 py-2 font-mono text-xs">{r.sku}</td>
              <td className="px-4 py-2 text-muted-foreground">{[colorLabel(r.color, mn.colors), r.size].filter(Boolean).join(" · ") || "—"}</td>
              <td className="px-4 py-2 text-right">
                <StockCell row={r} />
              </td>
              <td className="px-4 py-2 text-right text-muted-foreground tabular-nums">{r.threshold}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
