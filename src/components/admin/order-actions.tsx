"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatMnt } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import type { OrderStatus } from "@/lib/orders/state";
import { addOrderNoteAction, recordRefundAction, setOrderStatusAction, syncEbarimtAction } from "@/server/actions/admin";

const t = mn.admin;

/* ───────────── fulfillment ───────────── */

export function StatusControls({ orderId, next, carrier, trackingNumber }: { orderId: number; next: readonly OrderStatus[]; carrier: string | null; trackingNumber: string | null }) {
  const [pending, start] = useTransition();
  const [c, setC] = useState(carrier ?? "");
  const [tr, setTr] = useState(trackingNumber ?? "");
  const [note, setNote] = useState("");

  if (next.length === 0) return <p className="text-sm text-muted-foreground">{t.order.noMoves}</p>;

  const move = (to: OrderStatus) => {
    if (to === "cancelled" && !window.confirm(t.order.confirmCancel)) return;
    start(async () => {
      const r = await setOrderStatusAction({ orderId, to, carrier: c, trackingNumber: tr, note });
      if (r.ok) {
        toast.success(t.saved);
        setNote("");
      } else toast.error(r.error);
    });
  };

  return (
    <div className="space-y-3">
      {next.includes("shipped") && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="carrier">{t.order.carrier}</Label>
            <Input id="carrier" value={c} onChange={(e) => setC(e.target.value)} maxLength={60} className="h-9" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tracking">{t.order.tracking}</Label>
            <Input id="tracking" value={tr} onChange={(e) => setTr(e.target.value)} maxLength={80} className="h-9" />
          </div>
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="status-note">{t.order.noteOptional}</Label>
        <Input id="status-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} className="h-9" />
      </div>
      <div className="flex flex-wrap gap-2">
        {next.map((s) => (
          <Button key={s} onClick={() => move(s)} disabled={pending} variant={s === "cancelled" ? "destructive" : "default"} className="rounded-full">
            {t.order.moveTo(t.status[s])}
          </Button>
        ))}
      </div>
    </div>
  );
}

/* ───────────── refund ───────────── */

type Item = { id: number; name: string; qty: number; restockedQty: number };

export function RefundDialog({ orderId, remaining, items }: { orderId: number; remaining: number; items: Item[] }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [amount, setAmount] = useState(String(remaining));
  const [reason, setReason] = useState("");
  const [bankReference, setBankReference] = useState("");
  const [restock, setRestock] = useState<Record<number, string>>({});

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    start(async () => {
      const r = await recordRefundAction({
        orderId,
        amountMnt: Number(amount),
        reason,
        bankReference,
        restock: items.map((i) => ({ orderItemId: i.id, qty: Number(restock[i.id] || 0) })),
      });
      if (r.ok) {
        toast.success(t.refund.done);
        ref.current?.close();
        setReason("");
        setBankReference("");
        setRestock({});
      } else setError(r.error);
    });
  };

  return (
    <>
      <Button variant="outline" className="rounded-full" onClick={() => ref.current?.showModal()}>
        {t.refund.open}
      </Button>
      <dialog ref={ref} className="m-auto w-[min(92vw,34rem)] rounded-3xl border bg-card p-0 text-foreground backdrop:bg-black/40" aria-labelledby="refund-title">
        <form onSubmit={submit} className="space-y-4 p-6">
          <h2 id="refund-title" className="text-2xl">
            {t.refund.title}
          </h2>
          <p role="note" className="rounded-xl bg-amber-100 p-3 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100">
            {t.refund.warning}
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="refund-amount">{t.refund.amount}</Label>
            <Input id="refund-amount" type="number" min={1} max={remaining} step={1} required value={amount} onChange={(e) => setAmount(e.target.value)} className="h-10" />
            <p className="text-xs text-muted-foreground">{t.refund.max(formatMnt(remaining))}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="refund-reason">{t.refund.reason}</Label>
            <Input id="refund-reason" required minLength={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className="h-10" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="refund-ref">{t.refund.bankReference}</Label>
            <Input id="refund-ref" required minLength={3} maxLength={80} value={bankReference} onChange={(e) => setBankReference(e.target.value)} className="h-10" autoComplete="off" />
          </div>
          {items.some((i) => i.qty > i.restockedQty) && (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">{t.refund.restock}</legend>
              <p className="text-xs text-muted-foreground">{t.refund.restockHint}</p>
              {items
                .filter((i) => i.qty > i.restockedQty)
                .map((i) => (
                  <label key={i.id} className="flex items-center justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate">{i.name}</span>
                    <Input
                      type="number"
                      min={0}
                      max={i.qty - i.restockedQty}
                      value={restock[i.id] ?? ""}
                      placeholder="0"
                      onChange={(e) => setRestock((r) => ({ ...r, [i.id]: e.target.value }))}
                      className="h-9 w-20"
                      aria-label={`${t.refund.restock}: ${i.name}`}
                    />
                  </label>
                ))}
            </fieldset>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => ref.current?.close()}>
              {t.cancel}
            </Button>
            <Button type="submit" disabled={pending} className="rounded-full">
              {pending ? t.saving : t.refund.submit}
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}

/* ───────────── note & eBarimt ───────────── */

export function NoteForm({ orderId }: { orderId: number }) {
  const [pending, start] = useTransition();
  const [note, setNote] = useState("");
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await addOrderNoteAction({ orderId, note });
          if (r.ok) setNote("");
          else toast.error(r.error);
        });
      }}
    >
      <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t.order.notePlaceholder} maxLength={1000} className="h-9" aria-label={t.order.addNote} />
      <Button type="submit" disabled={pending || !note.trim()} variant="outline" className="rounded-full">
        {t.order.addNote}
      </Button>
    </form>
  );
}

export function EbarimtButtons({ orderId, failed }: { orderId: number; failed: boolean }) {
  const [pending, start] = useTransition();
  const run = (retryFailed: boolean) =>
    start(async () => {
      const r = await syncEbarimtAction({ orderId, retryFailed });
      if (r.ok) toast.success(t.saved);
      else toast.error(r.error);
    });
  return (
    <div className="flex flex-wrap gap-2">
      {failed ? (
        <Button size="sm" variant="outline" disabled={pending} onClick={() => run(true)} className="rounded-full">
          {t.ebarimt.retry}
        </Button>
      ) : (
        <Button size="sm" variant="outline" disabled={pending} onClick={() => run(false)} className="rounded-full">
          {t.ebarimt.sync}
        </Button>
      )}
    </div>
  );
}
