"use server";

import { sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { db } from "@/db";
import { getSessionUser } from "@/lib/auth/session";
import { maxQtyFor } from "@/lib/cart/totals";
import { CHECKOUT } from "@/lib/config";
import { mn } from "@/lib/i18n/mn";
import { CART_COOKIE, cartIdForWrite, currentCartId, mergeGuestCart, readGuestCartId } from "@/server/cart";

export type ActionResult = { ok: true; qty?: number } | { ok: false; error: string };

const variantId = z.number().int().positive().max(2_147_483_647);
const qty = z.number().int().min(0).max(CHECKOUT.maxQtyPerLine);

async function variantForSale(id: number) {
  const { rows } = await db().execute(sql`
    select v.stock from product_variants v join products p on p.id = v.product_id
    where v.id = ${id} and p.status = 'active'`);
  const row = rows[0] as { stock: number } | undefined;
  return row ? { stock: Number(row.stock) } : null;
}

export async function addToCartAction(input: { variantId: number; qty: number }): Promise<ActionResult> {
  const parsed = z.object({ variantId, qty: qty.min(1) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: mn.cart.errors.invalid };

  const variant = await variantForSale(parsed.data.variantId);
  if (!variant) return { ok: false, error: mn.cart.errors.unavailable };
  const max = maxQtyFor(variant.stock);
  if (max === 0) return { ok: false, error: mn.cart.errors.soldOut };

  const cartId = await cartIdForWrite();
  const { rows: existing } = await db().execute(
    sql`select qty from cart_items where cart_id = ${cartId} and variant_id = ${parsed.data.variantId}`,
  );
  const current = Number((existing[0] as { qty: number } | undefined)?.qty ?? 0);
  if (current >= max) return { ok: false, error: mn.cart.errors.maxReached(max) };

  const { rows } = await db().execute(sql`
    insert into cart_items (cart_id, variant_id, qty)
    values (${cartId}, ${parsed.data.variantId}, ${Math.min(parsed.data.qty, max)})
    on conflict (cart_id, variant_id)
    do update set qty = least(cart_items.qty + excluded.qty, ${max})
    returning qty`);
  await db().execute(sql`update carts set updated_at = now() where id = ${cartId}`);
  refresh();
  return { ok: true, qty: Number((rows[0] as { qty: number }).qty) };
}

/** qty 0 removes the line. Quantities above stock are clamped, not rejected. */
export async function setCartQtyAction(input: { variantId: number; qty: number }): Promise<ActionResult> {
  const parsed = z.object({ variantId, qty }).safeParse(input);
  if (!parsed.success) return { ok: false, error: mn.cart.errors.invalid };

  const cartId = await currentCartId();
  if (!cartId) return { ok: false, error: mn.cart.errors.invalid };

  if (parsed.data.qty === 0) {
    await db().execute(sql`delete from cart_items where cart_id = ${cartId} and variant_id = ${parsed.data.variantId}`);
    refresh();
    return { ok: true, qty: 0 };
  }

  const variant = await variantForSale(parsed.data.variantId);
  const max = variant ? maxQtyFor(variant.stock) : 0;
  if (max === 0) return { ok: false, error: mn.cart.errors.soldOut };
  const next = Math.min(parsed.data.qty, max);
  await db().execute(sql`
    update cart_items set qty = ${next}
    where cart_id = ${cartId} and variant_id = ${parsed.data.variantId}`);
  refresh();
  return { ok: true, qty: next };
}

export async function removeCartItemAction(input: { variantId: number }): Promise<ActionResult> {
  return setCartQtyAction({ variantId: input.variantId, qty: 0 });
}

/** Called right after sign-in / sign-up / OAuth return. */
export async function mergeGuestCartAction(): Promise<{ merged: number }> {
  const user = await getSessionUser();
  const guestId = await readGuestCartId();
  if (!user || !guestId) return { merged: 0 };
  const merged = await mergeGuestCart(user.id, guestId);
  (await cookies()).delete(CART_COOKIE);
  return { merged };
}
