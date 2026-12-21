import "server-only";
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { ShippingAddress } from "@/db/schema";
import {
  adminAlertEmail,
  deliveredEmail,
  orderConfirmationEmail,
  receiptEmail,
  refundEmail,
  shippedEmail,
  type EmailOrder,
  type ReceiptInfo,
} from "@/lib/email/templates";
import { PAID_STATUSES, type OrderStatus } from "@/lib/orders/state";
import { appUrl } from "@/server/verifymn";
import { sendEmail } from "./send";

/**
 * Customer and admin emails for orders. Callers run these inside after() or cron; none throws.
 * Idempotency keys are derived from the order (never from customer data), so every retry path
 * (after(), cron, a second callback) collapses into a single delivered email.
 */

type LoadedOrder = EmailOrder & {
  email: string;
  status: OrderStatus;
  confirmationSentAt: string | null;
  carrier: string | null;
  trackingNumber: string | null;
};

async function loadOrder(orderId: number): Promise<LoadedOrder | null> {
  const { rows } = await db().execute(sql`
    select id, email, status, created_at, subtotal_mnt, shipping_mnt, tax_mnt, total_mnt, shipping_method,
           shipping_address, confirmation_sent_at, carrier, tracking_number
    from orders where id = ${orderId}`);
  const o = rows[0] as Record<string, unknown> | undefined;
  if (!o) return null;
  const { rows: items } = await db().execute(sql`
    select product_name, qty, unit_price_mnt, options from order_items where order_id = ${orderId} order by id`);
  const address = o.shipping_address as ShippingAddress;
  return {
    id: Number(o.id),
    email: String(o.email),
    status: o.status as OrderStatus,
    fullName: address.fullName,
    createdAt: new Date(o.created_at as string).toISOString(),
    subtotalMnt: Number(o.subtotal_mnt),
    shippingMnt: Number(o.shipping_mnt),
    taxMnt: Number(o.tax_mnt),
    totalMnt: Number(o.total_mnt),
    shippingMethod: String(o.shipping_method),
    address,
    confirmationSentAt: o.confirmation_sent_at ? String(o.confirmation_sent_at) : null,
    carrier: (o.carrier as string | null) ?? null,
    trackingNumber: (o.tracking_number as string | null) ?? null,
    items: (items as Record<string, unknown>[]).map((i) => ({
      name: String(i.product_name),
      qty: Number(i.qty),
      unitPriceMnt: Number(i.unit_price_mnt),
      options: (i.options as { color?: string | null; size?: string | null }) ?? {},
    })),
  };
}

const orderUrl = (id: number) => `${appUrl()}/account/orders/${id}`;

async function emailEvent(orderId: number, note: string) {
  await db()
    .execute(sql`insert into order_events (order_id, type, note) values (${orderId}, 'email', ${note})`)
    .catch(() => undefined);
}

export type ConfirmationResult = "sent" | "already" | "skipped" | "failed";

/** Once per paid order. `confirmation_sent_at` is set only after the provider accepted it. */
export async function sendOrderConfirmation(orderId: number, receipt: ReceiptInfo = null): Promise<ConfirmationResult> {
  try {
    const o = await loadOrder(orderId);
    if (!o || !PAID_STATUSES.includes(o.status)) return "skipped";
    if (o.confirmationSentAt) return "already";
    const r = await sendEmail({
      to: o.email,
      content: orderConfirmationEmail(o, orderUrl(o.id), receipt),
      idempotencyKey: `order-${o.id}-confirmation`,
      tag: "order_confirmation",
    });
    if (!r.ok) return "failed";
    const { rows } = await db().execute(sql`
      update orders set confirmation_sent_at = now() where id = ${o.id} and confirmation_sent_at is null returning id`);
    if (rows.length > 0) await emailEvent(o.id, "Захиалгын баталгаажуулах имэйл илгээгдлээ");
    return r.duplicate || rows.length === 0 ? "already" : "sent";
  } catch (e) {
    console.warn(`[email] confirmation for order ${orderId} threw: ${e instanceof Error ? e.message : "unknown"}`);
    return "failed";
  }
}

/** A receipt issued after the confirmation went out. The lottery number is never stored or logged. */
export async function sendReceiptEmail(orderId: number, lottery: string): Promise<boolean> {
  try {
    const o = await loadOrder(orderId);
    if (!o) return false;
    const digest = createHash("sha256").update(lottery).digest("hex").slice(0, 16);
    const r = await sendEmail({
      to: o.email,
      content: receiptEmail(o.id, lottery, orderUrl(o.id)),
      idempotencyKey: `order-${o.id}-receipt-${digest}`,
      tag: "ebarimt_receipt",
    });
    if (r.ok) await emailEvent(o.id, "И-баримтын имэйл илгээгдлээ");
    return r.ok;
  } catch {
    console.warn(`[email] receipt email for order ${orderId} threw`);
    return false;
  }
}

/** After an admin moves an order to shipped / delivered. */
export async function sendStatusEmail(orderId: number, status: OrderStatus): Promise<boolean> {
  if (status !== "shipped" && status !== "delivered") return false;
  try {
    const o = await loadOrder(orderId);
    if (!o || o.status !== status) return false;
    const content =
      status === "shipped"
        ? shippedEmail(o, { carrier: o.carrier, trackingNumber: o.trackingNumber }, orderUrl(o.id))
        : deliveredEmail(o, orderUrl(o.id));
    const r = await sendEmail({ to: o.email, content, idempotencyKey: `order-${o.id}-${status}`, tag: `order_${status}` });
    if (r.ok && !r.duplicate) await emailEvent(o.id, status === "shipped" ? "Хүргэлтэд гарсан имэйл илгээгдлээ" : "Хүргэгдсэн имэйл илгээгдлээ");
    return r.ok;
  } catch {
    console.warn(`[email] ${status} email for order ${orderId} threw`);
    return false;
  }
}

export async function sendRefundEmail(refundId: number): Promise<boolean> {
  try {
    const { rows } = await db().execute(sql`select order_id, amount_mnt from refunds where id = ${refundId}`);
    const ref = rows[0] as { order_id: number; amount_mnt: number } | undefined;
    if (!ref) return false;
    const o = await loadOrder(Number(ref.order_id));
    if (!o) return false;
    const r = await sendEmail({
      to: o.email,
      content: refundEmail(o, Number(ref.amount_mnt), orderUrl(o.id)),
      idempotencyKey: `refund-${refundId}`,
      tag: "refund",
    });
    if (r.ok && !r.duplicate) await emailEvent(o.id, "Буцаалтын имэйл илгээгдлээ");
    return r.ok;
  } catch {
    console.warn(`[email] refund email ${refundId} threw`);
    return false;
  }
}

/**
 * Internal alert to ADMIN_ALERT_EMAIL. One email per code+order (per hour without an order).
 * `message` must not contain customer personal data, secrets or payment payloads.
 */
export async function alertAdmin(code: string, message: string, orderId?: number | null): Promise<void> {
  console.warn(`[alert] ${code}${orderId ? ` order ${orderId}` : ""}`);
  const to = process.env.ADMIN_ALERT_EMAIL?.trim();
  if (!to) return;
  try {
    const base = appUrl();
    const adminUrl = orderId ? `${base}/admin/orders/${orderId}` : `${base}/admin`;
    const bucket = orderId ? `order-${orderId}` : `h-${Math.floor(Date.now() / 3_600_000)}`;
    await sendEmail({
      to,
      content: adminAlertEmail(code, message, adminUrl, orderId),
      idempotencyKey: `alert-${code}-${bucket}`.slice(0, 256),
      tag: "admin_alert",
    });
  } catch {
    /* alerts are best effort; the log line above remains */
  }
}

/**
 * Cron: paid orders whose confirmation was never accepted by the provider. Waits 5 minutes after
 * payment so the after() path (which can include the eBarimt lottery number) goes first.
 * Real Verify.MN payments only — seed orders never get email.
 */
export async function sweepConfirmations(opts: { limit?: number; deadline?: number } = {}): Promise<{ sent: number; failed: number }> {
  const { rows } = await db().execute(sql`
    select o.id from orders o
    where o.confirmation_sent_at is null
      and o.status in ('paid','processing','shipped','delivered','partially_refunded')
      and o.paid_at < now() - interval '5 minutes'
      and o.paid_at > now() - interval '3 days'
      and exists (select 1 from payments p where p.order_id = o.id and p.status = 'paid' and p.invoice_id not like 'SEED-%')
    order by o.paid_at limit ${opts.limit ?? 20}`);
  const out = { sent: 0, failed: 0 };
  for (const r of rows as { id: number }[]) {
    if (opts.deadline && Date.now() > opts.deadline) break;
    const res = await sendOrderConfirmation(Number(r.id));
    if (res === "sent" || res === "already") out.sent++;
    else if (res === "failed") out.failed++;
  }
  return out;
}
