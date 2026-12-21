import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/session";
import { colorLabel, formatDate, formatMnt, formatOrderNumber } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { REVIEWABLE_ORDER_STATUSES } from "@/lib/reviews";
import { cn } from "@/lib/utils";
import { parseOrderNumber } from "@/server/orders";
import { getAccountOrder, isPayable } from "@/server/orders/view";

export const metadata: Metadata = { robots: { index: false } };

const t = mn.account;
const STEPS = ["placed", "paid", "processing", "shipped", "delivered"] as const;

export default async function OrderPage({ params }: PageProps<"/account/orders/[id]">) {
  const { id } = await params;
  const user = await requireUser(`/account/orders/${encodeURIComponent(id)}`);
  const orderId = parseOrderNumber(id);
  if (orderId === null) notFound();

  const o = await getAccountOrder(user.id, orderId);
  if (!o) notFound(); // missing or not yours → identical 404

  const reached = new Map<string, string>([["placed", o.createdAt]]);
  for (const e of o.events) if (e.status && !reached.has(e.status)) reached.set(e.status, e.createdAt);
  const cancelled = o.orderStatus === "cancelled";
  const reviewable = (REVIEWABLE_ORDER_STATUSES as readonly string[]).includes(o.orderStatus);
  const payable = isPayable({ status: o.orderStatus, holdExpiresAt: o.holdExpiresAt, paymentStatus: o.payment?.status ?? null });

  return (
    <div className="space-y-6">
      <Link href="/account" className="text-sm text-muted-foreground hover:underline">
        ← {t.order.back}
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-4xl">{formatOrderNumber(o.orderId)}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t.order.placed(formatDate(o.createdAt))} · <span data-testid="order-status">{t.status[o.orderStatus as keyof typeof t.status] ?? o.orderStatus}</span>
          </p>
        </div>
        {payable && (
          <Link href={`/checkout/pay/${o.orderId}`} prefetch={false} className={cn(buttonVariants(), "rounded-full px-5")}>
            {t.continuePayment}
          </Link>
        )}
      </div>

      {cancelled ? (
        <p className="rounded-2xl border bg-card p-5 text-sm text-muted-foreground">{t.order.cancelled}</p>
      ) : (
        <ol className="grid grid-cols-5 gap-2 rounded-2xl border bg-card p-5 text-center text-xs" aria-label={t.order.timeline}>
          {STEPS.map((s) => {
            const at = reached.get(s) ?? (s === "paid" && o.paidAt ? o.paidAt : undefined);
            return (
              <li key={s} className="space-y-2" aria-current={at ? "step" : undefined}>
                <span className={cn("mx-auto block h-1.5 rounded-full", at ? "bg-caramel" : "bg-muted")} />
                <span className={cn("block", !at && "text-muted-foreground")}>{t.order.steps[s]}</span>
                {at && <span className="block text-muted-foreground">{formatDate(at)}</span>}
              </li>
            );
          })}
        </ol>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <section className="rounded-2xl border bg-card p-5">
          <h2 className="mb-2 font-sans text-base font-medium">{t.order.items}</h2>
          <ul className="divide-y">
            {o.items.map((i, idx) => (
              <li key={idx} className="flex items-center gap-4 py-3">
                <span className="relative size-16 shrink-0 overflow-hidden rounded-xl bg-muted">
                  {i.imageUrl && <Image src={i.imageUrl} alt="" fill sizes="64px" className="object-cover" />}
                </span>
                <div className="min-w-0 flex-1">
                  <Link href={`/products/${i.slug}`} className="hover:underline">
                    {i.name}
                  </Link>
                  <p className="text-sm text-muted-foreground">
                    {[colorLabel(i.options.color, mn.colors), i.options.size].filter(Boolean).join(" · ")} {i.qty > 1 && `× ${i.qty}`}
                  </p>
                  {reviewable && i.productId && (
                    <Link href={`/products/${i.slug}#reviews`} className="text-sm underline underline-offset-4">
                      {t.order.writeReview}
                    </Link>
                  )}
                </div>
                <span className="tabular-nums">{formatMnt(i.qty * i.unitPriceMnt)}</span>
              </li>
            ))}
          </ul>
        </section>

        <div className="space-y-6">
          <section className="rounded-2xl border bg-card p-5">
            <h2 className="mb-3 font-sans text-base font-medium">{t.order.summary}</h2>
            <dl className="space-y-1.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">{t.order.subtotal}</dt>
                <dd className="tabular-nums">{formatMnt(o.subtotalMnt)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">{t.order.shipping}</dt>
                <dd className="tabular-nums">{o.shippingMnt === 0 ? mn.checkout.free : formatMnt(o.shippingMnt)}</dd>
              </div>
              <div className="flex justify-between border-t pt-2 font-medium">
                <dt>{t.order.total}</dt>
                <dd className="tabular-nums">{formatMnt(o.totalMnt)}</dd>
              </div>
              <div className="flex justify-between text-xs text-muted-foreground">
                <dt>{t.order.vat}</dt>
                <dd className="tabular-nums">{formatMnt(o.taxMnt)}</dd>
              </div>
              {o.refundedMnt > 0 && (
                <div className="flex justify-between text-destructive">
                  <dt>{t.order.refunded}</dt>
                  <dd className="tabular-nums">−{formatMnt(o.refundedMnt)}</dd>
                </div>
              )}
            </dl>
          </section>
          <section className="rounded-2xl border bg-card p-5">
            <h2 className="mb-2 font-sans text-base font-medium">{t.order.address}</h2>
            <p className="text-sm">{mn.checkout.methods[o.shippingMethod as keyof typeof mn.checkout.methods] ?? o.shippingMethod}</p>
            <address className="mt-1 text-sm leading-relaxed text-muted-foreground not-italic">
              {o.address.fullName} · {o.address.phone}
              <br />
              {o.address.province}, {o.address.district}, {o.address.khoroo}
              <br />
              {o.address.line}
            </address>
            {(o.carrier || o.trackingNumber) && (
              <p className="mt-3 text-sm">
                {t.order.tracking}: {o.carrier} <span className="font-mono">{o.trackingNumber}</span>
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
