import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requireAdmin } from "@/lib/auth/session";
import { formatMnt } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { cn } from "@/lib/utils";
import { listAdminProducts } from "@/server/admin/queries";

export const metadata: Metadata = { title: mn.admin.productsPage.title, robots: { index: false, follow: false } };

const t = mn.admin.productsPage;

export default async function AdminProductsPage({ searchParams }: PageProps<"/admin/products">) {
  await requireAdmin("/admin/products");
  const sp = await searchParams;
  const q = (Array.isArray(sp.q) ? sp.q[0] : sp.q)?.slice(0, 100) ?? "";
  const rows = await listAdminProducts(q);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-4xl">{t.title}</h1>
        <Link href="/admin/products/new" className={cn(buttonVariants(), "h-10 rounded-full px-5")}>
          {t.new}
        </Link>
      </div>
      <form className="flex max-w-md gap-2">
        <Input name="q" defaultValue={q} placeholder={t.searchPlaceholder} className="h-9" aria-label={mn.admin.search} />
        <button type="submit" className="h-9 rounded-full bg-foreground px-4 text-sm text-background">
          {mn.admin.search}
        </button>
      </form>
      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr className="border-b">
              <th className="px-4 py-3 font-normal">{t.cols.product}</th>
              <th className="px-4 py-3 font-normal">{t.cols.status}</th>
              <th className="px-4 py-3 font-normal">{t.cols.category}</th>
              <th className="px-4 py-3 text-right font-normal">{t.cols.variants}</th>
              <th className="px-4 py-3 text-right font-normal">{t.cols.stock}</th>
              <th className="px-4 py-3 text-right font-normal">{t.cols.price}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                  {mn.admin.empty}
                </td>
              </tr>
            )}
            {rows.map((p) => (
              <tr key={p.id} className="border-b last:border-0 hover:bg-muted/40">
                <td className="px-4 py-2.5">
                  <Link href={`/admin/products/${p.id}`} className="flex items-center gap-3 hover:underline">
                    <span className="relative size-10 shrink-0 overflow-hidden rounded-lg bg-muted">
                      {p.image && <Image src={p.image} alt="" fill sizes="40px" className="object-cover" />}
                    </span>
                    <span>
                      {p.name}
                      <span className="block text-xs text-muted-foreground">{p.slug}</span>
                    </span>
                  </Link>
                </td>
                <td className="px-4 py-2.5">{t.status[p.status as keyof typeof t.status] ?? p.status}</td>
                <td className="px-4 py-2.5 text-muted-foreground">{p.category}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{p.variants}</td>
                <td className={cn("px-4 py-2.5 text-right tabular-nums", p.stock === 0 && "text-destructive")}>{p.stock}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{formatMnt(p.minPrice)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
