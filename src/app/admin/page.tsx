import type { Metadata } from "next";
import Link from "next/link";
import { OrderStatusBadge, PaymentStatusText } from "@/components/admin/badges";
import { LiveTestCard } from "@/components/admin/live-test";
import { RevenueChart } from "@/components/admin/revenue-chart";
import { requireAdmin } from "@/lib/auth/session";
import { colorLabel, formatDate, formatMnt, formatOrderNumber } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { getDashboard, type Kpi } from "@/server/admin/queries";

export const metadata: Metadata = { title: mn.admin.title, robots: { index: false, follow: false } };

const t = mn.admin.dashboard;

function change({ current, previous }: Kpi) {
  if (previous === 0) return null;
  const pct = ((current - previous) / previous) * 100;
  return `${pct >= 0 ? "▲" : "▼"} ${Math.abs(pct).toLocaleString("mn-MN", { maximumFractionDigits: 1 })}%`;
}

function KpiTile({ label, kpi, money = true }: { label: string; kpi: Kpi; money?: boolean }) {
  const c = change(kpi);
  return (
    <div className="rounded-2xl border bg-card p-5">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-2 text-3xl tracking-tight tabular-nums">{money ? formatMnt(kpi.current) : kpi.current.toLocaleString("mn-MN")}</p>
      <p className="mt-1 text-xs text-muted-foreground">{c ? t.vsPrev(c) : t.noPrev}</p>
    </div>
  );
}

export default async function AdminDashboard() {
  await requireAdmin("/admin");
  const d = await getDashboard();
  const { alerts } = d;
  const hasAlerts = alerts.paymentErrors.length + alerts.needsRefund.length + alerts.ebarimtFailed.length > 0;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-4xl">{mn.admin.nav.dashboard}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t.kpi30}</p>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiTile label={t.revenue} kpi={d.kpis.revenue} />
        <KpiTile label={t.orders} kpi={d.kpis.orders} money={false} />
        <KpiTile label={t.aov} kpi={d.kpis.aov} />
        <KpiTile label={t.refunds} kpi={d.kpis.refunds} />
      </section>

      <section className="rounded-2xl border bg-card p-5">
        <RevenueChart data={d.daily} />
      </section>

      <section className="rounded-2xl border bg-card p-5" aria-labelledby="alerts">
        <h2 id="alerts" className="mb-3 font-sans text-base font-medium">
          {t.alerts}
        </h2>
        {!hasAlerts && <p className="text-sm text-muted-foreground">{t.noAlerts}</p>}
        <div className="grid gap-6 md:grid-cols-3">
          {alerts.needsRefund.length > 0 && (
            <div>
              <h3 className="mb-2 font-sans text-sm font-medium text-destructive">{t.needsRefund}</h3>
              <ul className="space-y-1 text-sm">
                {alerts.needsRefund.map((o) => (
                  <li key={o.id} className="flex justify-between gap-2">
                    <Link href={`/admin/orders/${o.id}`} className="hover:underline">
                      {formatOrderNumber(o.id)}
                    </Link>
                    <PaymentStatusText status={o.paymentStatus} />
                    <span className="tabular-nums">{formatMnt(o.totalMnt - o.refundedMnt)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {alerts.ebarimtFailed.length > 0 && (
            <div>
              <h3 className="mb-2 font-sans text-sm font-medium text-destructive">{t.ebarimtFailed}</h3>
              <ul className="space-y-1 text-sm">
                {alerts.ebarimtFailed.map((r) => (
                  <li key={r.orderId} className="flex justify-between gap-2">
                    <Link href={`/admin/orders/${r.orderId}`} className="hover:underline">
                      {formatOrderNumber(r.orderId)}
                    </Link>
                    <code className="text-xs text-muted-foreground">{r.error}</code>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {alerts.paymentErrors.length > 0 && (
            <div>
              <h3 className="mb-2 font-sans text-sm font-medium">{t.paymentErrors}</h3>
              <ul className="space-y-1 text-sm">
                {alerts.paymentErrors.map((e) => (
                  <li key={e.id} className="flex justify-between gap-2">
                    <span className="text-muted-foreground">{formatDate(e.at)}</span>
                    <span>
                      {e.source}/{e.type}
                    </span>
                    <code className="text-xs">{e.error}</code>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border bg-card p-5 lg:col-span-2">
          <h2 className="mb-3 font-sans text-base font-medium">{t.recent}</h2>
          <ul className="divide-y text-sm">
            {d.recentOrders.map((o) => (
              <li key={o.id} className="flex items-center gap-3 py-2.5">
                <Link href={`/admin/orders/${o.id}`} className="w-24 font-medium hover:underline">
                  {formatOrderNumber(o.id)}
                </Link>
                <span className="min-w-0 flex-1 truncate text-muted-foreground">{o.email}</span>
                <OrderStatusBadge status={o.status} />
                <span className="w-28 text-right tabular-nums">{formatMnt(o.totalMnt)}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-2xl border bg-card p-5">
          <h2 className="mb-3 font-sans text-base font-medium">{t.top}</h2>
          {d.topProducts.length === 0 ? (
            <p className="text-sm text-muted-foreground">{mn.admin.empty}</p>
          ) : (
            <ol className="space-y-2 text-sm">
              {d.topProducts.map((p) => (
                <li key={p.slug} className="flex justify-between gap-3">
                  <span className="min-w-0 truncate">{p.name}</span>
                  <span className="shrink-0 text-muted-foreground tabular-nums">
                    {t.sold(p.qty)} · {formatMnt(p.revenue)}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      <section className="rounded-2xl border bg-card p-5">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="font-sans text-base font-medium">{t.lowStock}</h2>
          <Link href="/admin/inventory?low=1" className="text-sm hover:underline">
            {mn.admin.nav.inventory} →
          </Link>
        </div>
        {d.lowStock.length === 0 ? (
          <p className="text-sm text-muted-foreground">{mn.admin.empty}</p>
        ) : (
          <ul className="grid gap-2 text-sm sm:grid-cols-2">
            {d.lowStock.map((v) => (
              <li key={v.variantId} className="flex justify-between gap-3">
                <Link href={`/admin/products/${v.productId}`} className="min-w-0 truncate hover:underline">
                  {v.name} <span className="text-muted-foreground">{[colorLabel(v.color, mn.colors), v.size].filter(Boolean).join(" · ")}</span>
                </Link>
                <span className={v.stock === 0 ? "font-medium text-destructive tabular-nums" : "tabular-nums"}>
                  {v.stock} / {v.threshold}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <LiveTestCard />
    </div>
  );
}
