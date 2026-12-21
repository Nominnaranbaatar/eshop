"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { QPAY_PAYEE_DISPLAY_NAME } from "@/lib/config";
import { formatMnt, formatOrderNumber } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { cn } from "@/lib/utils";
import { cancelOrderAction, retryInvoiceAction } from "@/server/actions/checkout";
import type { PayView } from "@/server/orders/view";

const t = mn.pay;
const PAID_ORDER = new Set(["paid", "processing", "shipped", "delivered"]);
const POLL_MS = 3_000;

type Phase = "waiting" | "paid" | "creating" | "failed" | "cancelled" | "expired" | "refund" | "mismatch";

function phaseOf(orderStatus: string, paymentStatus: string | null): Phase {
  if (paymentStatus === "paid_needs_refund") return "refund";
  if (paymentStatus === "amount_mismatch") return "mismatch";
  if (PAID_ORDER.has(orderStatus)) return "paid";
  if (paymentStatus === "create_failed") return "failed";
  if (orderStatus === "cancelled") return paymentStatus === "expired" ? "expired" : "cancelled";
  if (paymentStatus === "creating") return "creating";
  if (paymentStatus === "open") return "waiting";
  return "cancelled";
}

function qrSrc(qr: string) {
  return qr.startsWith("data:") ? qr : `data:image/png;base64,${qr}`;
}

function useCountdown(until: string | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!until) return;
    const id = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(id);
  }, [until]);
  if (!until) return null;
  return Math.max(0, Math.floor((new Date(until).getTime() - now) / 1_000));
}

export function PayPanel({ view, mock }: { view: PayView; mock: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [checking, setChecking] = useState(false);
  const phase = phaseOf(view.orderStatus, view.payment?.status ?? null);
  const order = formatOrderNumber(view.orderId);
  const current = `${view.orderStatus}/${view.payment?.status}`;

  const poll = useCallback(async () => {
    try {
      const res = await fetch(`/api/payments/${view.orderId}/status`, { cache: "no-store" });
      if (!res.ok) return;
      const s = (await res.json()) as { orderStatus: string; paymentStatus: string | null };
      if (`${s.orderStatus}/${s.paymentStatus}` !== current) router.refresh();
    } catch {
      // offline: try again next tick
    }
  }, [router, view.orderId, current]);

  // Poll while the tab is visible and the outcome is still open.
  useEffect(() => {
    if (phase !== "waiting" && phase !== "creating") return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      clearInterval(timer);
      if (document.visibilityState === "visible") timer = setInterval(poll, POLL_MS);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void poll();
      start();
    };
    start();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [phase, poll]);

  const secondsLeft = useCountdown(phase === "waiting" ? view.holdExpiresAt : null);

  const check = async () => {
    setChecking(true);
    await poll();
    router.refresh();
    setChecking(false);
  };
  const cancel = () => {
    if (!window.confirm(t.cancelConfirm)) return;
    startTransition(async () => {
      await cancelOrderAction({ orderId: view.orderId });
    });
  };
  const retry = () =>
    startTransition(async () => {
      await retryInvoiceAction({ orderId: view.orderId });
    });
  const mockPay = () =>
    startTransition(async () => {
      await fetch(`/api/dev/mock-pay/${encodeURIComponent(view.payment!.invoiceId!)}`, { method: "POST" });
      router.refresh();
    });

  if (phase !== "waiting") {
    const msg: Record<Exclude<Phase, "waiting">, { title: string; body: string }> = {
      paid: { title: t.paidTitle, body: t.paidBody(order) },
      creating: { title: t.creatingTitle, body: t.creatingBody },
      failed: { title: t.failedTitle, body: t.failedBody },
      cancelled: { title: t.cancelledTitle, body: t.cancelledBody },
      expired: { title: t.expiredTitle, body: t.cancelledBody },
      refund: { title: t.refundTitle, body: t.refundBody },
      mismatch: { title: t.mismatchTitle, body: t.mismatchBody },
    };
    return (
      <section className="rounded-3xl border bg-card p-8 text-center" data-testid="pay-status" data-phase={phase}>
        <h2 className="text-2xl">{msg[phase].title}</h2>
        <p className="mx-auto mt-3 max-w-md text-muted-foreground">{msg[phase].body}</p>
        <p className="mt-4 font-medium tabular-nums">{formatMnt(view.totalMnt)}</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          {phase === "creating" && (
            <>
              <Button onClick={retry} disabled={pending} className="h-11 rounded-full px-6">
                {t.retry}
              </Button>
              <Button variant="outline" onClick={cancel} disabled={pending} className="h-11 rounded-full px-6">
                {t.cancel}
              </Button>
            </>
          )}
          {phase === "paid" && (
            <Link href="/account" className={cn(buttonVariants(), "h-11 rounded-full px-6")}>
              {t.viewOrder}
            </Link>
          )}
          {(phase === "failed" || phase === "cancelled" || phase === "expired") && (
            <Link href="/cart" className={cn(buttonVariants(), "h-11 rounded-full px-6")}>
              {t.backToCart}
            </Link>
          )}
          <Link href="/products" className={cn(buttonVariants({ variant: "outline" }), "h-11 rounded-full px-6")}>
            {t.continueShopping}
          </Link>
        </div>
      </section>
    );
  }

  const p = view.payment!;
  const mm = secondsLeft === null ? null : `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, "0")}`;

  return (
    <section className="grid gap-8 rounded-3xl border bg-card p-6 sm:p-8 md:grid-cols-[260px_1fr]" data-testid="pay-status" data-phase="waiting">
      <div className="space-y-3 text-center">
        {p.qrImage && (
          // eslint-disable-next-line @next/next/no-img-element -- data: URL from the payment provider
          <img src={qrSrc(p.qrImage)} alt="QPay QR" width={260} height={260} className="mx-auto aspect-square w-full max-w-64 rounded-xl bg-white p-2" />
        )}
        <p className="text-sm text-muted-foreground">{t.scan}</p>
      </div>

      <div className="space-y-6">
        <dl className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-muted-foreground">{t.amount}</dt>
            <dd className="text-2xl font-medium tabular-nums" data-testid="pay-amount">
              {formatMnt(view.totalMnt)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t.payee}</dt>
            <dd className="font-medium">{QPAY_PAYEE_DISPLAY_NAME}</dd>
          </div>
        </dl>
        <p className="text-xs text-muted-foreground">{t.payeeNote(QPAY_PAYEE_DISPLAY_NAME)}</p>

        {secondsLeft !== null && (
          <p className="text-sm" aria-live="polite">
            {secondsLeft > 0 ? (
              <>
                {t.holdLeft}: <span className="font-medium tabular-nums">{mm}</span>
              </>
            ) : (
              t.holdOver
            )}
          </p>
        )}

        {p.urls.length > 0 && (
          <div className="space-y-2 md:hidden">
            <p className="text-sm text-muted-foreground">{t.orOpenBank}</p>
            <ul className="grid grid-cols-3 gap-2">
              {p.urls.map((u) => (
                <li key={u.name}>
                  <a href={u.link} className="flex flex-col items-center gap-1 rounded-xl border p-2 text-center text-xs" rel="noopener noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element -- bank logos come from the provider */}
                    {u.logo && <img src={u.logo} alt="" width={40} height={40} className="size-10 rounded-lg" />}
                    {u.name}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}

        <p className="text-sm text-muted-foreground">{t.waiting}</p>

        <div className="flex flex-wrap gap-3">
          <Button onClick={check} disabled={checking || pending} className="h-11 rounded-full px-6">
            {checking ? t.checking : t.check}
          </Button>
          <Button variant="outline" onClick={cancel} disabled={pending} className="h-11 rounded-full px-6">
            {t.cancel}
          </Button>
        </div>

        {mock && p.invoiceId && (
          <div className="space-y-2 rounded-2xl border border-dashed border-caramel p-4">
            <p className="text-xs text-muted-foreground">{t.mockNote}</p>
            <Button variant="secondary" onClick={mockPay} disabled={pending} className="rounded-full">
              {t.mockPay}
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
