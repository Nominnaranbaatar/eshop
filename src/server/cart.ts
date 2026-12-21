import "server-only";
import { cache } from "react";
import { sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { db, type Db, type Tx } from "@/db";
import { getSessionUser } from "@/lib/auth/session";
import type { CartLine } from "@/lib/cart/totals";

/**
 * Cart ownership:
 * - signed in → carts.user_id = user.id
 * - guest     → carts.user_id IS NULL, id kept in an httpOnly cookie (random UUID, unguessable)
 * A guest cookie is only ever honoured for a cart with user_id IS NULL, so it can never reach
 * someone else's cart. On sign-in the guest cart is merged into the user's cart in one statement.
 */

export const CART_COOKIE = "maison_cart";
const CART_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type Conn = Db | Tx;

export function cartCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: CART_COOKIE_MAX_AGE,
  };
}

export async function readGuestCartId(): Promise<string | null> {
  const value = (await cookies()).get(CART_COOKIE)?.value;
  return value && UUID_RE.test(value) ? value.toLowerCase() : null;
}

async function ensureUserCart(conn: Conn, userId: string): Promise<string> {
  const { rows } = await conn.execute(sql`
    insert into carts (user_id) values (${userId})
    on conflict (user_id) do update set updated_at = now()
    returning id`);
  return (rows[0] as { id: string }).id;
}

async function guestCartExists(conn: Conn, cartId: string): Promise<boolean> {
  const { rows } = await conn.execute(sql`select 1 from carts where id = ${cartId} and user_id is null`);
  return rows.length > 0;
}

/**
 * Move every guest line into the user's cart (quantities add up, capped at 99), then drop the
 * guest cart. Safe to run twice or concurrently: the DELETE … RETURNING claims each line once.
 */
export async function mergeGuestCart(userId: string, guestCartId: string): Promise<number> {
  return db().transaction(async (tx) => {
    // Lock the guest cart row; skip if it is not a guest cart (or already merged).
    const { rows: guest } = await tx.execute(
      sql`select id from carts where id = ${guestCartId} and user_id is null for update`,
    );
    if (guest.length === 0) return 0;
    const userCartId = await ensureUserCart(tx, userId);
    const { rows } = await tx.execute(sql`
      with moved as (
        delete from cart_items where cart_id = ${guestCartId}
        returning variant_id, qty, added_at
      )
      insert into cart_items (cart_id, variant_id, qty, added_at)
      select ${userCartId}, variant_id, least(qty, 99), added_at from moved
      on conflict (cart_id, variant_id)
      do update set qty = least(cart_items.qty + excluded.qty, 99)
      returning variant_id`);
    await tx.execute(sql`delete from carts where id = ${guestCartId} and user_id is null`);
    return rows.length;
  });
}

/** Cart id for reading (never creates). Merges a leftover guest cart for signed-in users. */
export const currentCartId = cache(async (): Promise<string | null> => {
  const [user, guestId] = await Promise.all([getSessionUser(), readGuestCartId()]);
  if (user) {
    // Fallback for sign-ins that skipped the explicit merge action; the stale cookie is harmless.
    if (guestId) await mergeGuestCart(user.id, guestId);
    const { rows } = await db().execute(sql`select id from carts where user_id = ${user.id}`);
    return (rows[0] as { id: string } | undefined)?.id ?? null;
  }
  if (guestId && (await guestCartExists(db(), guestId))) return guestId;
  return null;
});

/** Cart id for writing (server actions only: may set the guest cookie). */
export async function cartIdForWrite(): Promise<string> {
  const user = await getSessionUser();
  if (user) return ensureUserCart(db(), user.id);

  const guestId = await readGuestCartId();
  if (guestId && (await guestCartExists(db(), guestId))) return guestId;

  const { rows } = await db().execute(sql`insert into carts (user_id) values (null) returning id`);
  const id = (rows[0] as { id: string }).id;
  (await cookies()).set(CART_COOKIE, id, cartCookieOptions());
  return id;
}

type LineRow = {
  variant_id: number;
  qty: number;
  sku: string;
  color: string | null;
  size: string | null;
  price_mnt: number;
  compare_at_mnt: number | null;
  stock: number;
  slug: string;
  name: string;
  status: string;
  image: string | null;
};

export async function getCartLines(cartId: string | null): Promise<CartLine[]> {
  if (!cartId) return [];
  const { rows } = await db().execute(sql`
    select ci.variant_id, ci.qty, v.sku, v.color, v.size, v.price_mnt, v.compare_at_mnt, v.stock,
           p.slug, p.name, p.status, img.url as image
    from cart_items ci
    join product_variants v on v.id = ci.variant_id
    join products p on p.id = v.product_id
    left join lateral (
      select url from product_media m where m.product_id = p.id and m.type = 'image'
      order by m.position limit 1
    ) img on true
    where ci.cart_id = ${cartId}
    order by ci.added_at asc, ci.variant_id asc`);
  return (rows as LineRow[]).map((r) => ({
    variantId: Number(r.variant_id),
    qty: Number(r.qty),
    sku: r.sku,
    color: r.color,
    size: r.size,
    priceMnt: Number(r.price_mnt),
    compareAtMnt: r.compare_at_mnt === null ? null : Number(r.compare_at_mnt),
    stock: Number(r.stock),
    slug: r.slug,
    name: r.name,
    active: r.status === "active",
    image: r.image,
  }));
}

export async function getCurrentCart(): Promise<CartLine[]> {
  return getCartLines(await currentCartId());
}

/** Header badge: total units. */
export async function getCartCount(): Promise<number> {
  const id = await currentCartId();
  if (!id) return 0;
  const { rows } = await db().execute(sql`select coalesce(sum(qty), 0)::int as n from cart_items where cart_id = ${id}`);
  return Number((rows[0] as { n: number }).n);
}
