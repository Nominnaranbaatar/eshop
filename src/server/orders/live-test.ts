import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { CHECKOUT } from "@/lib/config";
import { cancelOrderTx, ensureInvoice, type CreateOrderResult, type PaymentDeps } from "./payments";

/**
 * Real-money smoke test for launch (docs/RUNBOOK_100MNT.md). An admin creates a 100₮ order for
 * themselves with no shipping and no stock, then pays it with a real bank app. Everything after
 * that is the normal path: invoice, callback, markPaid, email, eBarimt, refund.
 * The order is a real sale (it appears in finance CSV and gets a real receipt); the admin
 * refunds it by bank transfer and records the refund, which also returns the receipt.
 */
export const LIVE_TEST = { amountMnt: 100, sku: "LIVE-TEST", name: "Туршилтын төлбөр" } as const;

export async function createLiveTestOrder(
  deps: PaymentDeps,
  admin: { id: string; email: string },
  phone: string,
): Promise<CreateOrderResult> {
  const amount = LIVE_TEST.amountMnt;
  const vat = Math.round((amount * 10) / 110);
  const created = await db().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${admin.id}, 0))`);

    // Only one live test at a time: an unpaid earlier one is superseded.
    const { rows: others } = await tx.execute(sql`
      select o.id from orders o
      where o.user_id = ${admin.id} and o.status = 'pending'
        and exists (select 1 from order_items i where i.order_id = o.id and i.sku = ${LIVE_TEST.sku})
      order by o.id for update`);
    for (const o of others as { id: number }[]) await cancelOrderTx(tx, Number(o.id), "Шинэ туршилтаар солигдсон", `admin:${admin.id}`);

    const address = { fullName: "Туршилтын захиалга", phone, province: "Улаанбаатар", district: "—", khoroo: "—", line: "Хүргэлтгүй (төлбөрийн туршилт)" };
    const { rows } = await tx.execute(sql`
      insert into orders (user_id, email, phone, status, subtotal_mnt, shipping_mnt, tax_mnt, total_mnt,
        shipping_method, shipping_address, hold_expires_at, ebarimt_recipient)
      values (${admin.id}, ${admin.email}, ${phone}, 'pending', ${amount}, 0, ${vat}, ${amount},
        'ub_standard'::shipping_method, ${JSON.stringify(address)}::jsonb,
        now() + make_interval(mins => ${CHECKOUT.holdMinutes}), 'citizen'::ebarimt_recipient)
      returning id`);
    const orderId = Number((rows[0] as { id: number }).id);
    await tx.execute(sql`
      insert into order_items (order_id, product_name, product_slug, sku, options, unit_price_mnt, qty)
      values (${orderId}, ${LIVE_TEST.name}, 'live-test', ${LIVE_TEST.sku}, '{}'::jsonb, ${amount}, 1)`);
    await tx.execute(sql`
      insert into order_events (order_id, type, status, note, actor)
      values (${orderId}, 'status_change', 'pending'::order_status, 'Бодит төлбөрийн туршилт (100₮) үүсгэсэн', ${`admin:${admin.id}`})`);
    const { rows: pay } = await tx.execute(sql`
      insert into payments (order_id, idempotency_key, amount_mnt, status)
      values (${orderId}, ${`order-${orderId}-1`}, ${amount}, 'creating') returning id`);
    return { orderId, paymentId: Number((pay[0] as { id: number }).id) };
  });

  const payment = await ensureInvoice(deps, created.paymentId);
  return { orderId: created.orderId, reused: false, payment };
}
