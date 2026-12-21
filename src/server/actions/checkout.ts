"use server";

import { sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { getSessionUser } from "@/lib/auth/session";
import { checkoutSchema } from "@/lib/checkout/order";
import { mn } from "@/lib/i18n/mn";
import { paymentDeps } from "@/server/orders/deps";
import { cancelOrderByCustomer, CheckoutError, createOrder, ensureInvoice } from "@/server/orders/payments";

export type CreateOrderActionResult =
  | { ok: true; orderId: number }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

const FIELD_MESSAGES: Record<string, string> = mn.checkout.errors as unknown as Record<string, string>;

export async function createOrderAction(input: unknown): Promise<CreateOrderActionResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: mn.checkout.errors.generic };

  const parsed = checkoutSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "");
      const msgKey = issue.message in FIELD_MESSAGES ? issue.message : key;
      fieldErrors[key] ??= typeof FIELD_MESSAGES[msgKey] === "string" ? FIELD_MESSAGES[msgKey] : mn.checkout.errors.generic;
    }
    return { ok: false, error: Object.values(fieldErrors)[0] ?? mn.checkout.errors.generic, fieldErrors };
  }

  try {
    const res = await createOrder(paymentDeps(), { id: user.id, email: user.email }, parsed.data);
    refresh();
    return { ok: true, orderId: res.orderId };
  } catch (e) {
    if (e instanceof CheckoutError) {
      const msg =
        e.code === "out_of_stock"
          ? mn.checkout.errors.outOfStock(e.detail?.name ?? "", e.detail?.available ?? 0)
          : e.code === "empty"
            ? mn.checkout.errors.empty
            : e.code === "amount"
              ? mn.checkout.errors.amount
              : mn.checkout.errors.cartChanged;
      return { ok: false, error: msg };
    }
    console.error("[checkout] createOrder failed", e instanceof Error ? e.message : "unknown");
    return { ok: false, error: mn.checkout.errors.generic };
  }
}

const orderIdSchema = z.object({ orderId: z.number().int().positive().max(2_147_483_647) });

export async function cancelOrderAction(input: { orderId: number }): Promise<{ ok: boolean }> {
  const user = await getSessionUser();
  const parsed = orderIdSchema.safeParse(input);
  if (!user || !parsed.success) return { ok: false };
  const ok = await cancelOrderByCustomer(user.id, parsed.data.orderId);
  refresh();
  return { ok };
}

/** Pay page "Дахин оролдох" when invoice creation is still pending. */
export async function retryInvoiceAction(input: { orderId: number }): Promise<{ ok: boolean }> {
  const user = await getSessionUser();
  const parsed = orderIdSchema.safeParse(input);
  if (!user || !parsed.success) return { ok: false };
  const { rows } = await db().execute(sql`
    select p.id from payments p join orders o on o.id = p.order_id
    where o.id = ${parsed.data.orderId} and o.user_id = ${user.id} and o.status = 'pending' and p.status = 'creating'
    order by p.id desc limit 1`);
  const paymentId = (rows[0] as { id: number } | undefined)?.id;
  if (!paymentId) return { ok: false };
  const res = await ensureInvoice(paymentDeps(), Number(paymentId));
  refresh();
  return { ok: res.status === "open" };
}
