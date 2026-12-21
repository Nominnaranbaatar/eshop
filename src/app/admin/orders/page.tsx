import type { Metadata } from "next";
import Link from "next/link";
import { OrderStatusBadge, PaymentStatusText } from "@/components/admin/badges";
import { Input } from "@/components/ui/input";
import { requireAdmin } from "@/lib/auth/session";
import { formatDate, formatMnt, formatOrderNumber } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { cn } from "@/lib/utils";
import { listOrders, ORDER_TABS, type OrderTab } from "@/server/admin/queries";

export const metadata: Metadata = { title: mn.admin.ordersPage.title, robots: { index: false, follow: false } };

const t = mn.admin.ordersPage;

function href(tab: OrderTab, q: string, page = 1) {
  const p = new URLSearchParams();
  if (tab !== "all") p.set("tab", tab);
  if (q) p.set("q", q);
  if (page > 1) p.set("page", String(page));
  const s = p.toString();
  return `/admin/orders${s ? `?${s}` : ""}`;
}

export default async function AdminOrdersPage({ searchParams }: PageProps<"/admin/orders">) {
  await requireAdmin("/admin/orders");
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const tab = (ORDER_TABS as readonly string[]).includes(one(sp.tab)) ? (one(sp.tab) as OrderTab) : "all";
  const q = one(sp.q).slice(0, 100);
  const page = Math.max(1, Number.parseInt(one(sp.page), 10) || 1);
  const { rows, total, pageSize } = await listOrders(tab, q, page);
  const pages = Math.max(1, Math.ceil(total / pageSize));

  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Ulaanbaatar" });
  const monthStart = `${today.slice(0, 8)}01`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-4xl">{t.title}</h1>
        <form action="/api/admin/finance.csv" className="flex flex-wrap items-end gap-2 text-sm">
          <label className="space-y-1">
            <span className="block text-xs text-muted-foreground">{t.from}</span>
            <Input type="date" name="from" defaultValue={monthStart} className="h-9 w-40" required />
          </label>
          <label className="space-y-1">
            <span className="block text-xs text-muted-foreground">{t.to}</span>
            <Input type="date" name="to" defaultValue={today} className="h-9 w-40" required />
          </label>
          <button type="submit" className="h-9 rounded-full border px-4 hover:bg-muted">
            {t.exportCsv}
          </button>
        </form>
      </div>

      <nav className="flex gap-1 overflow-x-auto border-b pb-px text-sm">
        {ORDER_TABS.map((k) => (
          <Link
            key={k}
            href={href(k, q)}
            aria-current={k === tab ? "page" : undefined}
            className={cn("-mb-px border-b-2 border-transparent px-3 py-2 whitespace-nowrap", k === tab ? "border-foreground font-medium" : "text-muted-foreground hover:text-foreground")}
          >
            {t.tabs[k]}
          </Link>
        ))}
      </nav>

      <form className="flex max-w-md gap-2">
        {tab !== "all" && <input type="hidden" name="tab" value={tab} />}
        <Input name="q" defaultValue={q} placeholder={t.searchPlaceholder} className="h-9" aria-label={mn.admin.search} />
        <button type="submit" className="h-9 rounded-full bg-foreground px-4 text-sm text-background">
          {mn.admin.search}
        </button>
      </form>

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr className="border-b">
              <th className="px-4 py-3 font-normal">{t.cols.order}</th>
              <th className="px-4 py-3 font-normal">{t.cols.customer}</th>
              <th className="px-4 py-3 font-normal">{t.cols.status}</th>
              <th className="px-4 py-3 font-normal">{t.cols.payment}</th>
              <th className="px-4 py-3 text-right font-normal">{t.cols.total}</th>
              <th className="px-4 py-3 font-normal">{t.cols.date}</th>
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
            {rows.map((o) => (
              <tr key={o.id} className="border-b last:border-0 hover:bg-muted/40" data-testid="admin-order-row">
                <td className="px-4 py-3">
                  <Link href={`/admin/orders/${o.id}`} className="font-medium hover:underline">
                    {formatOrderNumber(o.id)}
                  </Link>
                </td>
                <td className="px-4 py-3">
                  <div>{o.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {o.email} · {o.phone}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <OrderStatusBadge status={o.status} />
                </td>
                <td className="px-4 py-3">
                  <PaymentStatusText status={o.paymentStatus} />
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {formatMnt(o.totalMnt)}
                  {o.refundedMnt > 0 && <div className="text-xs text-destructive">−{formatMnt(o.refundedMnt)}</div>}
                </td>
                <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">{formatDate(o.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <div className="flex items-center justify-center gap-4 text-sm">
          {page > 1 ? <Link href={href(tab, q, page - 1)}>← {mn.admin.prev}</Link> : <span />}
          <span className="text-muted-foreground">{mn.admin.page(page, pages)}</span>
          {page < pages ? <Link href={href(tab, q, page + 1)}>{mn.admin.next} →</Link> : <span />}
        </div>
      )}
    </div>
  );
}
