import "server-only";
import { sendOrderConfirmation, sendReceiptEmail } from "@/server/email/orders";
import { syncReceipt, type SyncResult } from "@/server/ebarimt";
import { ebarimtEnabled, ebarimtGateway } from "@/server/verifymn";
import type { EbarimtGateway } from "@/lib/verifymn/types";

/**
 * A fresh eBarimt lottery number exists only in this response (never stored): put it in the
 * confirmation if that has not gone out yet, otherwise send it in its own receipt email.
 */
export async function deliverLottery(orderId: number, r: SyncResult): Promise<void> {
  if (r.action !== "issued" || !r.lottery) return;
  const c = await sendOrderConfirmation(orderId, { lottery: r.lottery });
  if (c !== "sent") await sendReceiptEmail(orderId, r.lottery);
}

/** Receipt sync from cron / admin actions, plus delivery of the lottery number. */
export async function syncReceiptAndNotify(gw: EbarimtGateway, orderId: number, actor?: string): Promise<SyncResult> {
  const r = await syncReceipt(gw, orderId, actor);
  await deliverLottery(orderId, r);
  return r;
}

/**
 * Work that follows a confirmed payment, run with after() so the response is not delayed:
 * eBarimt first (so the confirmation can carry the lottery number), then the confirmation email.
 * Failures are left for the cron pass (same Idempotency-Keys), never thrown.
 */
export async function afterPayment(orderId: number): Promise<void> {
  let receipt: { lottery: string } | null = null;
  if (ebarimtEnabled()) {
    try {
      const r = await syncReceipt(ebarimtGateway(), orderId);
      if (r.action === "issued" && r.lottery) receipt = { lottery: r.lottery };
      if (r.action === "failed") console.warn(`[ebarimt] order ${orderId}: ${r.error ?? "failed"}`);
    } catch {
      console.warn(`[ebarimt] order ${orderId}: sync threw; cron will retry`);
    }
  }
  const c = await sendOrderConfirmation(orderId, receipt);
  if (receipt && c !== "sent") await sendReceiptEmail(orderId, receipt.lottery);
}
