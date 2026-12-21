import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { alertAdmin } from "@/server/email/orders";
import { receiptBody, type ReceiptOrder } from "@/lib/ebarimt";
import { PAID_STATUSES, type OrderStatus } from "@/lib/orders/state";
import { isRetryable, needsAdminAlert, VerifyError, type EbarimtGateway } from "@/lib/verifymn/types";

/**
 * eBarimt receipts, converged towards what the order needs:
 *   desired amount = total − refunded while money is held (paid … partially_refunded), else 0.
 * Exactly one receipt row per order is `is_current`. A change of amount = return the current
 * receipt (whole-receipt cancellation) and issue a new one (Verify.MN has no partial edit).
 *
 * RESULT_UNKNOWN / timeouts: resend with the SAME Idempotency-Key and body within 24 h
 * (a new key would create a duplicate receipt). Permanent errors stop and wait for an admin.
 *
 * `lottery` / `qrData` are returned to the caller for immediate delivery to the customer and are
 * never persisted (Verify.MN docs forbid storing them).
 */

export type SyncResult = {
  action: "none" | "issued" | "returned" | "pending" | "failed";
  /** Only on a fresh issue (null on replays). Deliver to the customer; do not store. */
  lottery?: string | null;
  qrData?: string | null;
  error?: string;
};

type ReceiptRow = {
  id: number;
  idempotency_key: string;
  ddtd: string | null;
  status: "pending" | "issued" | "failed" | "result_unknown" | "cancelled";
  amount_mnt: number;
  created_at: string;
};

/** Same key may be replayed for 24 h; stop a little earlier to stay safely inside the window. */
const SAME_KEY_WINDOW_MS = 23 * 60 * 60_000;
const TIMEOUT_MS = 10_000;

async function loadOrder(orderId: number): Promise<(ReceiptOrder & { status: OrderStatus; refundedMnt: number; realPayment: boolean }) | null> {
  const { rows } = await db().execute(sql`
    select id, status, total_mnt, shipping_mnt, refunded_mnt, ebarimt_recipient, ebarimt_consumer_no, ebarimt_customer_reg_no,
      exists (select 1 from payments p where p.order_id = o.id and p.status = 'paid' and p.invoice_id not like 'SEED-%') as real_payment
    from orders o where id = ${orderId}`);
  const o = rows[0] as Record<string, unknown> | undefined;
  if (!o) return null;
  const { rows: items } = await db().execute(sql`
    select product_name, qty, unit_price_mnt from order_items where order_id = ${orderId} order by id`);
  return {
    id: Number(o.id),
    status: o.status as OrderStatus,
    totalMnt: Number(o.total_mnt),
    shippingMnt: Number(o.shipping_mnt),
    refundedMnt: Number(o.refunded_mnt),
    realPayment: Boolean(o.real_payment),
    ebarimtRecipient: o.ebarimt_recipient as ReceiptOrder["ebarimtRecipient"],
    ebarimtConsumerNo: (o.ebarimt_consumer_no as string | null) ?? null,
    ebarimtCustomerRegNo: (o.ebarimt_customer_reg_no as string | null) ?? null,
    items: (items as Record<string, unknown>[]).map((i) => ({
      name: String(i.product_name),
      qty: Number(i.qty),
      unitPriceMnt: Number(i.unit_price_mnt),
    })),
  };
}

async function currentReceipt(orderId: number): Promise<ReceiptRow | null> {
  const { rows } = await db().execute(sql`
    select id, idempotency_key, ddtd, status, amount_mnt, created_at
    from ebarimt_receipts where order_id = ${orderId} and is_current`);
  const r = rows[0] as ReceiptRow | undefined;
  return r ? { ...r, id: Number(r.id), amount_mnt: Number(r.amount_mnt) } : null;
}

async function note(orderId: number, text: string, actor = "system") {
  await db().execute(sql`
    insert into order_events (order_id, type, note, actor) values (${orderId}, 'ebarimt', ${text}, ${actor})`);
}

function alert(orderId: number, code: string): Promise<void> {
  return alertAdmin(`EBARIMT_${code}`, "И-баримт олгох / цуцлахад алдаа гарлаа. Захиалгын хуудаснаас шалгаад дахин оролдоно уу.", orderId);
}

/** New current row for `amount` (unique index makes a concurrent second insert a no-op). */
async function createRow(orderId: number, amount: number): Promise<void> {
  await db().execute(sql`
    insert into ebarimt_receipts (order_id, idempotency_key, amount_mnt, replaces_id)
    select ${orderId},
           'ebarimt-' || ${orderId} || '-' || (count(*) + 1),
           ${amount},
           (select id from ebarimt_receipts where order_id = ${orderId} and status = 'cancelled' order by id desc limit 1)
    from ebarimt_receipts where order_id = ${orderId}
    on conflict do nothing`);
}

async function issue(gw: EbarimtGateway, order: ReceiptOrder, row: ReceiptRow): Promise<SyncResult> {
  if (Date.now() - new Date(row.created_at).getTime() > SAME_KEY_WINDOW_MS && row.status === "result_unknown") {
    // Outside the replay window a resend could duplicate the receipt: a person must check eBarimt.
    await db().execute(sql`
      update ebarimt_receipts set status = 'failed', error = 'RESULT_UNKNOWN_EXPIRED', updated_at = now() where id = ${row.id}`);
    await note(order.id, "И-баримтын хариу 24 цагт тодорхойгүй хэвээр — гараар шалгана уу");
    await alert(order.id, "RESULT_UNKNOWN_EXPIRED");
    return { action: "failed", error: "RESULT_UNKNOWN_EXPIRED" };
  }

  try {
    const r = await gw.createReceipt(receiptBody(order, row.amount_mnt), { idempotencyKey: row.idempotency_key, timeoutMs: TIMEOUT_MS });
    await db().execute(sql`
      update ebarimt_receipts
      set status = 'issued', ddtd = ${r.ddtd}, vat_mnt = ${r.vat ?? null}, issued_at = now(),
          attempts = attempts + 1, error = null, updated_at = now()
      where id = ${row.id}`);
    await note(order.id, `И-баримт олгогдлоо (${row.amount_mnt}₮)`);
    return { action: "issued", lottery: r.lottery ?? null, qrData: r.qrData ?? null };
  } catch (e) {
    const code = e instanceof VerifyError ? e.code : "UNKNOWN";
    const knownDdtd = e instanceof VerifyError && typeof e.details.ddtd === "string" ? e.details.ddtd : null;
    if (code === "IDEMPOTENCY_CONFLICT" && knownDdtd) {
      // Key already produced a receipt (response no longer cached): adopt it.
      await db().execute(sql`
        update ebarimt_receipts set status = 'issued', ddtd = ${knownDdtd}, issued_at = coalesce(issued_at, now()),
          attempts = attempts + 1, error = null, updated_at = now()
        where id = ${row.id}`);
      return { action: "issued", lottery: null, qrData: null };
    }
    if (isRetryable(e)) {
      await db().execute(sql`
        update ebarimt_receipts set status = 'result_unknown', attempts = attempts + 1, error = ${code}, updated_at = now()
        where id = ${row.id}`);
      return { action: "pending", error: code };
    }
    await db().execute(sql`
      update ebarimt_receipts set status = 'failed', attempts = attempts + 1, error = ${code}, updated_at = now()
      where id = ${row.id}`);
    await note(order.id, `И-баримт олгож чадсангүй: ${code}`);
    if (needsAdminAlert(code) || code === "VALIDATION_FAILED") await alert(order.id, code);
    return { action: "failed", error: code };
  }
}

async function returnCurrent(gw: EbarimtGateway, orderId: number, row: ReceiptRow, actor: string): Promise<SyncResult> {
  try {
    await gw.returnReceipt(row.ddtd!, { timeoutMs: TIMEOUT_MS });
  } catch (e) {
    const code = e instanceof VerifyError ? e.code : "UNKNOWN";
    if (code !== "ALREADY_RETURNED") {
      await db().execute(sql`update ebarimt_receipts set error = ${code}, updated_at = now() where id = ${row.id}`);
      if (!isRetryable(e)) await alert(orderId, `RETURN_${code}`);
      return { action: isRetryable(e) ? "pending" : "failed", error: code };
    }
  }
  await db().execute(sql`
    update ebarimt_receipts set status = 'cancelled', is_current = false, cancelled_at = now(), error = null, updated_at = now()
    where id = ${row.id}`);
  await note(orderId, `И-баримт цуцлагдлаа (${row.amount_mnt}₮)`, actor);
  return { action: "returned" };
}

/** Bring the order's receipt in line with what it should be. Safe to call repeatedly (cron does). */
export async function syncReceipt(gw: EbarimtGateway, orderId: number, actor = "system"): Promise<SyncResult> {
  let last: SyncResult = { action: "none" };
  // At most: resolve unknown → return old → issue new.
  for (let step = 0; step < 4; step++) {
    const order = await loadOrder(orderId);
    if (!order) return { action: "none" };
    // Seed/demo orders never get a receipt.
    const desired = order.realPayment && PAID_STATUSES.includes(order.status) ? order.totalMnt - order.refundedMnt : 0;
    const cur = await currentReceipt(orderId);

    if (!cur) {
      if (desired <= 0) return last;
      await createRow(orderId, desired);
      continue;
    }
    if (cur.status === "failed") {
      if (desired <= 0) {
        await db().execute(sql`update ebarimt_receipts set is_current = false, updated_at = now() where id = ${cur.id}`);
      }
      return { action: "failed", error: "NEEDS_ADMIN" };
    }
    if (cur.status === "pending" || cur.status === "result_unknown") {
      // Must learn whether this key produced a receipt before doing anything else.
      const r = await issue(gw, order, cur);
      if (r.action !== "issued") return r;
      last = r;
      continue;
    }
    // issued
    if (cur.amount_mnt === desired) return last;
    const r = await returnCurrent(gw, orderId, cur, actor);
    if (r.action !== "returned") return r;
    last = desired > 0 ? last : r;
  }
  return last;
}

/** Admin "retry" after a permanent failure (e.g. balance topped up): a fresh key is safe because no receipt exists. */
export async function retryFailedReceipt(gw: EbarimtGateway, orderId: number, adminId: string): Promise<SyncResult> {
  await db().execute(sql`
    update ebarimt_receipts set is_current = false, updated_at = now()
    where order_id = ${orderId} and is_current and status = 'failed'`);
  await note(orderId, "И-баримтыг дахин оролдов", `admin:${adminId}`);
  return syncReceipt(gw, orderId, `admin:${adminId}`);
}

/** Orders whose receipt is not in its desired state (cron). */
export async function ordersNeedingReceiptSync(limit = 20): Promise<number[]> {
  const { rows } = await db().execute(sql`
    select o.id from orders o
    left join ebarimt_receipts r on r.order_id = o.id and r.is_current
    where exists (select 1 from payments p where p.order_id = o.id and p.status = 'paid' and p.invoice_id not like 'SEED-%') -- real Verify.MN payments only (never seed data)
      and ((r.id is null and o.status in ('paid','processing','shipped','delivered','partially_refunded') and o.total_mnt > o.refunded_mnt)
       or r.status in ('pending','result_unknown')
       or (r.status = 'issued' and r.amount_mnt <> case when o.status in ('paid','processing','shipped','delivered','partially_refunded')
                                                        then o.total_mnt - o.refunded_mnt else 0 end))
    order by o.id limit ${limit}`);
  return (rows as { id: number }[]).map((r) => Number(r.id));
}
