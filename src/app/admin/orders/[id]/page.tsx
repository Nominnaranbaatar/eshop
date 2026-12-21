import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OrderStatusBadge, PaymentStatusText } from "@/components/admin/badges";
import { EbarimtButtons, NoteForm, RefundDialog, StatusControls } from "@/components/admin/order-actions";
import { requireAdmin } from "@/lib/auth/session";
import { colorLabel, formatDateTime, formatMnt, formatOrderNumber } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { adminNextStatuses, refundableStatus } from "@/lib/orders/state";
import { cn } from "@/lib/utils";
import { getAdminOrder } from "@/server/admin/queries";
import { ebarimtEnabled } from "@/server/verifymn";

export const metadata: Metadata = { robots: { index: false, follow: false } };

const t = mn.admin;

function Card({ title, children, className, action }: { title: string; children: React.ReactNode; className?: string; action?: React.ReactNode }) {
  return (
    <section className={cn("space-y-3 rounded-2xl border bg-card p-5", className)}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-sans text-base font-medium">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export default async function AdminOrderPage({ params }: PageProps<"/admin/orders/[id]">) {
  const { id } = await params;
  await requireAdmin(`/admin/orders/${encodeURIComponent(id)}`);
  if (!/^\d{1,10}$/.test(id)) notFound();
  const o = await getAdminOrder(Number(id));
  if (!o) notFound();

  const remaining = o.totalMnt - o.refundedMnt;
  const lastPayment = o.payments[0]?.status ?? null;
  const canRefund = refundableStatus(o.status, lastPayment) && remaining > 0;
  const currentReceipt = o.receipts.find((r) => r.isCurrent);
  const ebOn = ebarimtEnabled();
  const recipient = t.order.recipient[o.ebarimtRecipient as keyof typeof t.order.recipient] ?? o.ebarimtRecipient;

  return (
    <div className="space-y-6">
      <Link href="/admin/orders" className="text-sm text-muted-foreground hover:underline">
        ← {t.order.back}
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-4xl">{formatOrderNumber(o.id)}</h1>
        <OrderStatusBadge status={o.status} />
        <PaymentStatusText status={lastPayment} />
        <span className="text-sm text-muted-foreground">{formatDateTime(o.createdAt)}</span>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Card title={t.order.items}>
            <ul className="divide-y text-sm">
              {o.items.map((i) => (
                <li key={i.id} className="flex justify-between gap-4 py-2.5">
                  <div className="min-w-0">
                    <Link href={`/products/${i.slug}`} className="hover:underline">
                      {i.name}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {[i.sku, colorLabel(i.options.color, mn.colors), i.options.size].filter(Boolean).join(" · ")}
                      {i.restockedQty > 0 && ` · ${t.order.restocked(i.restockedQty)}`}
                    </p>
                  </div>
                  <span className="shrink-0 tabular-nums">
                    {i.qty} × {formatMnt(i.unitPriceMnt)}
                  </span>
                </li>
              ))}
            </ul>
            <dl className="space-y-1 border-t pt-3 text-sm">
              {(
                [
                  [t.order.subtotal, o.subtotalMnt],
                  [t.order.shippingFee, o.shippingMnt],
                  [t.order.vat, o.taxMnt],
                ] as const
              ).map(([k, v]) => (
                <div key={k} className="flex justify-between text-muted-foreground">
                  <dt>{k}</dt>
                  <dd className="tabular-nums">{formatMnt(v)}</dd>
                </div>
              ))}
              <div className="flex justify-between font-medium">
                <dt>{t.order.total}</dt>
                <dd className="tabular-nums">{formatMnt(o.totalMnt)}</dd>
              </div>
              {o.refundedMnt > 0 && (
                <>
                  <div className="flex justify-between text-destructive">
                    <dt>{t.order.refunded}</dt>
                    <dd className="tabular-nums">−{formatMnt(o.refundedMnt)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt>{t.order.remaining}</dt>
                    <dd className="tabular-nums">{formatMnt(remaining)}</dd>
                  </div>
                </>
              )}
            </dl>
          </Card>

          <Card title={t.order.fulfillment}>
            <StatusControls orderId={o.id} next={adminNextStatuses(o.status)} carrier={o.carrier} trackingNumber={o.trackingNumber} />
            <p className="text-xs text-muted-foreground">
              {t.order.paidBySystem} {t.order.cancelPaidHint}
            </p>
          </Card>

          <Card title={t.order.refunds} action={canRefund ? <RefundDialog orderId={o.id} remaining={remaining} items={o.items} /> : null}>
            {o.refunds.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t.refund.none}</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="py-1 font-normal">{t.refund.cols.date}</th>
                    <th className="py-1 text-right font-normal">{t.refund.cols.amount}</th>
                    <th className="py-1 pl-4 font-normal">{t.refund.cols.reason}</th>
                    <th className="py-1 font-normal">{t.refund.cols.ref}</th>
                  </tr>
                </thead>
                <tbody>
                  {o.refunds.map((r) => (
                    <tr key={r.id} className="border-t">
                      <td className="py-2 whitespace-nowrap">{formatDateTime(r.createdAt)}</td>
                      <td className="py-2 text-right tabular-nums">{formatMnt(r.amountMnt)}</td>
                      <td className="py-2 pl-4">{r.reason}</td>
                      <td className="py-2 font-mono text-xs">{r.bankReference}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>

          <Card title={t.order.activity}>
            <NoteForm orderId={o.id} />
            <ol className="space-y-2 text-sm">
              {[...o.events].reverse().map((e) => (
                <li key={e.id} className="flex gap-3">
                  <span className="w-32 shrink-0 text-xs text-muted-foreground tabular-nums">{formatDateTime(e.createdAt)}</span>
                  <span className="min-w-0">
                    {e.status && <OrderStatusBadge status={e.status as never} />} {e.note}
                    <span className="block text-xs text-muted-foreground">
                      {e.type} · {e.actor.startsWith("admin:") ? "admin" : e.actor}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <div className="space-y-6">
          <Card title={t.order.customer}>
            <dl className="space-y-1 text-sm">
              <dd className="font-medium">{o.address.fullName}</dd>
              <dd>{o.email}</dd>
              <dd className="tabular-nums">{o.phone}</dd>
            </dl>
          </Card>
          <Card title={t.order.shipping}>
            <p className="text-sm">
              {mn.checkout.methods[o.shippingMethod as keyof typeof mn.checkout.methods] ?? o.shippingMethod}
            </p>
            <address className="text-sm text-muted-foreground not-italic">
              {o.address.province}, {o.address.district}, {o.address.khoroo}
              <br />
              {o.address.line}
            </address>
            {(o.carrier || o.trackingNumber) && (
              <p className="text-sm">
                {o.carrier} {o.trackingNumber && <code className="text-xs">{o.trackingNumber}</code>}
              </p>
            )}
          </Card>

          <Card title={t.order.payments}>
            <ul className="space-y-2 text-sm">
              {o.payments.map((p) => (
                <li key={p.id} className="space-y-0.5">
                  <div className="flex justify-between gap-2">
                    <PaymentStatusText status={p.status} />
                    <span className="tabular-nums">{formatMnt(p.amountMnt)}</span>
                  </div>
                  <p className="truncate font-mono text-xs text-muted-foreground">{p.invoiceId ?? "—"}</p>
                  {p.error && <p className="text-xs text-destructive">{p.error}</p>}
                </li>
              ))}
            </ul>
            {o.paymentEvents.length > 0 && (
              <details className="text-xs">
                <summary className="cursor-pointer text-muted-foreground">payment_events ({o.paymentEvents.length})</summary>
                <ul className="mt-2 space-y-1">
                  {o.paymentEvents.map((e) => (
                    <li key={e.id} className="flex gap-2">
                      <span className="text-muted-foreground tabular-nums">{formatDateTime(e.at)}</span>
                      <span>
                        {e.source}/{e.type}
                      </span>
                      {e.error && <code className="text-destructive">{e.error}</code>}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </Card>

          <Card title={t.order.ebarimt} action={ebOn && (canRefund || o.receipts.length > 0) ? <EbarimtButtons orderId={o.id} failed={currentReceipt?.status === "failed"} /> : null}>
            <p className="text-xs text-muted-foreground">
              {t.order.ebarimtInfo(recipient)}
              {o.ebarimtConsumerNo && ` · ${o.ebarimtConsumerNo}`}
              {o.ebarimtCustomerRegNo && ` · ${o.ebarimtCustomerRegNo}`}
            </p>
            {!ebOn && <p className="text-xs text-muted-foreground">{t.ebarimt.disabled}</p>}
            {o.receipts.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t.ebarimt.none}</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {o.receipts.map((r) => (
                  <li key={r.id} className={cn("space-y-0.5", !r.isCurrent && "opacity-60")}>
                    <div className="flex justify-between gap-2">
                      <span>
                        {t.ebarimt.status[r.status as keyof typeof t.ebarimt.status] ?? r.status}
                        {r.isCurrent && <span className="text-xs text-muted-foreground"> · {t.ebarimt.current}</span>}
                      </span>
                      <span className="tabular-nums">{formatMnt(r.amountMnt)}</span>
                    </div>
                    {r.ddtd && <p className="truncate font-mono text-xs text-muted-foreground">{r.ddtd}</p>}
                    {r.error && <p className="text-xs text-destructive">{r.error}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title={t.order.resendConfirmation}>
            <p className="text-xs text-muted-foreground">{t.order.emailPhase9}</p>
          </Card>
        </div>
      </div>
    </div>
  );
}
