import "server-only";
import { sql } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { canTransition, refundableStatus, statusAfterRefund, type OrderStatus } from "@/lib/orders/state";
import { cancelOrderTx } from "./payments";

/**
 * Admin order operations. Each runs in one transaction with the order row locked, so two admins
 * (or an admin and the payment callback) cannot interleave.
 */

export class AdminOrderError extends Error {
  constructor(
    readonly code:
      | "not_found"
      | "invalid_transition"
      | "not_refundable"
      | "exceeds_remaining"
      | "bad_amount"
      | "restock_exceeds"
      | "duplicate_reference",
    message = code,
  ) {
    super(message);
    this.name = "AdminOrderError";
  }
}

export type RefundInput = {
  orderId: number;
  amountMnt: number;
  reason: string;
  /** Bank transfer reference of the money the admin already sent (unique). */
  bankReference: string;
  restock: { orderItemId: number; qty: number }[];
};

type LockedOrder = { id: number; status: OrderStatus; total_mnt: number; refunded_mnt: number; payment_status: string | null };

async function lockOrder(tx: Tx, orderId: number): Promise<LockedOrder> {
  const { rows } = await tx.execute(sql`
    select o.id, o.status, o.total_mnt, o.refunded_mnt,
           (select status from payments where order_id = o.id order by id desc limit 1) as payment_status
    from orders o where o.id = ${orderId} for update of o`);
  const o = rows[0] as LockedOrder | undefined;
  if (!o) throw new AdminOrderError("not_found");
  return { ...o, total_mnt: Number(o.total_mnt), refunded_mnt: Number(o.refunded_mnt) };
}

/**
 * Records a refund the admin has ALREADY sent by bank transfer (this moves no money).
 * Never exceeds what is left; optional per-line restock never exceeds what was not yet restocked.
 */
export async function recordRefund(adminId: string, input: RefundInput): Promise<{ refundId: number; status: OrderStatus }> {
  if (!Number.isInteger(input.amountMnt) || input.amountMnt <= 0) throw new AdminOrderError("bad_amount");

  try {
    return await db().transaction(async (tx) => {
      const o = await lockOrder(tx, input.orderId);
      if (!refundableStatus(o.status, o.payment_status)) throw new AdminOrderError("not_refundable");
      if (input.amountMnt > o.total_mnt - o.refunded_mnt) throw new AdminOrderError("exceeds_remaining");

      const { rows: dup } = await tx.execute(sql`select 1 from refunds where bank_reference = ${input.bankReference}`);
      if (dup.length > 0) throw new AdminOrderError("duplicate_reference");

      const restocked: { orderItemId: number; qty: number }[] = [];
      for (const r of input.restock.filter((x) => x.qty > 0)) {
        const { rows } = await tx.execute(sql`
          update order_items set restocked_qty = restocked_qty + ${r.qty}
          where id = ${r.orderItemId} and order_id = ${o.id} and restocked_qty + ${r.qty} <= qty
          returning variant_id`);
        if (rows.length === 0) throw new AdminOrderError("restock_exceeds");
        const variantId = (rows[0] as { variant_id: number | null }).variant_id;
        if (variantId !== null) {
          await tx.execute(sql`update product_variants set stock = stock + ${r.qty} where id = ${variantId}`);
        }
        restocked.push({ orderItemId: r.orderItemId, qty: r.qty });
      }

      const { rows: ins } = await tx.execute(sql`
        insert into refunds (order_id, amount_mnt, reason, bank_reference, restocked, created_by)
        values (${o.id}, ${input.amountMnt}, ${input.reason}, ${input.bankReference}, ${JSON.stringify(restocked)}::jsonb, ${adminId})
        returning id`);

      const refunded = o.refunded_mnt + input.amountMnt;
      const next = statusAfterRefund(o.status, refunded, o.total_mnt);
      if (next !== o.status && !canTransition(o.status, next, "system")) throw new AdminOrderError("invalid_transition");
      await tx.execute(sql`
        update orders set refunded_mnt = ${refunded}, status = ${next}::order_status, updated_at = now() where id = ${o.id}`);
      await tx.execute(sql`
        insert into order_events (order_id, type, status, note, actor)
        values (${o.id}, 'refund', ${next}::order_status,
                ${`Буцаалт ${input.amountMnt}₮ бүртгэв (${input.reason})`}, ${`admin:${adminId}`})`);
      return { refundId: Number((ins[0] as { id: number }).id), status: next };
    });
  } catch (e) {
    // Two admins submitting the same reference at once: the unique index wins.
    if ((e as { code?: string })?.code === "23505" || (e as { cause?: { code?: string } })?.cause?.code === "23505") {
      throw new AdminOrderError("duplicate_reference");
    }
    throw e;
  }
}

/** Admin fulfillment step (or cancelling a still-pending order, which releases its stock). */
export async function adminSetStatus(
  adminId: string,
  orderId: number,
  to: OrderStatus,
  opts: { carrier?: string | null; trackingNumber?: string | null; note?: string | null } = {},
): Promise<OrderStatus> {
  return db().transaction(async (tx) => {
    const o = await lockOrder(tx, orderId);
    if (!canTransition(o.status, to, "admin")) throw new AdminOrderError("invalid_transition");
    const actor = `admin:${adminId}`;

    if (to === "cancelled") {
      await cancelOrderTx(tx, orderId, opts.note || "Админ цуцлав", actor);
      return to;
    }
    await tx.execute(sql`
      update orders
      set status = ${to}::order_status,
          carrier = coalesce(${opts.carrier ?? null}, carrier),
          tracking_number = coalesce(${opts.trackingNumber ?? null}, tracking_number),
          updated_at = now()
      where id = ${orderId}`);
    await tx.execute(sql`
      insert into order_events (order_id, type, status, note, actor)
      values (${orderId}, 'status_change', ${to}::order_status, ${opts.note ?? null}, ${actor})`);
    return to;
  });
}

export async function addOrderNote(adminId: string, orderId: number, note: string): Promise<void> {
  await db().execute(sql`
    insert into order_events (order_id, type, note, actor) values (${orderId}, 'note', ${note}, ${`admin:${adminId}`})`);
}
