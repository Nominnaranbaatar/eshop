import type { Metadata } from "next";
import Link from "next/link";
import { InventoryTable } from "@/components/admin/inventory-table";
import { Input } from "@/components/ui/input";
import { requireAdmin } from "@/lib/auth/session";
import { mn } from "@/lib/i18n/mn";
import { cn } from "@/lib/utils";
import { listInventory } from "@/server/admin/queries";

export const metadata: Metadata = { title: mn.admin.inventory.title, robots: { index: false, follow: false } };

const t = mn.admin.inventory;

export default async function InventoryPage({ searchParams }: PageProps<"/admin/inventory">) {
  await requireAdmin("/admin/inventory");
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const lowOnly = one(sp.low) === "1";
  const q = one(sp.q).slice(0, 100);
  const rows = await listInventory(lowOnly, q);
  const toggle = new URLSearchParams({ ...(q ? { q } : {}), ...(lowOnly ? {} : { low: "1" }) }).toString();

  return (
    <div className="space-y-6">
      <h1 className="text-4xl">{t.title}</h1>
      <div className="flex flex-wrap items-center gap-3">
        <form className="flex max-w-md flex-1 gap-2">
          {lowOnly && <input type="hidden" name="low" value="1" />}
          <Input name="q" defaultValue={q} placeholder={mn.admin.productsPage.searchPlaceholder} className="h-9" aria-label={mn.admin.search} />
          <button type="submit" className="h-9 rounded-full bg-foreground px-4 text-sm text-background">
            {mn.admin.search}
          </button>
        </form>
        <Link
          href={`/admin/inventory${toggle ? `?${toggle}` : ""}`}
          aria-pressed={lowOnly}
          className={cn("h-9 rounded-full border px-4 text-sm leading-9", lowOnly && "bg-foreground text-background")}
        >
          {t.lowOnly}
        </Link>
      </div>
      <p className="text-sm text-muted-foreground">{t.hint}</p>
      <InventoryTable rows={rows} />
    </div>
  );
}
