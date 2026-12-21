"use server";

import { and, eq, sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { db, schema } from "@/db";
import { getSessionUser } from "@/lib/auth/session";
import { serializeCompare, toggleCompare, COMPARE_MAX } from "@/lib/compare";
import { mn } from "@/lib/i18n/mn";
import { COMPARE_COOKIE, getCompareIds } from "@/server/lists";

const productId = z.number().int().positive().max(2_147_483_647);

async function productIsActive(id: number) {
  const { rows } = await db().execute(sql`select 1 from products where id = ${id} and status = 'active'`);
  return rows.length > 0;
}

export type ToggleResult =
  | { ok: true; saved: boolean }
  | { ok: false; error: string; signIn?: boolean };

export async function toggleWishlistAction(input: { productId: number }): Promise<ToggleResult> {
  const parsed = z.object({ productId }).safeParse(input);
  if (!parsed.success) return { ok: false, error: mn.cart.errors.invalid };
  const user = await getSessionUser();
  if (!user) return { ok: false, error: mn.wishlist.signInFirst, signIn: true };

  const where = and(
    eq(schema.wishlistItems.userId, user.id),
    eq(schema.wishlistItems.productId, parsed.data.productId),
  );
  const removed = await db().delete(schema.wishlistItems).where(where).returning();
  if (removed.length > 0) {
    refresh();
    return { ok: true, saved: false };
  }
  if (!(await productIsActive(parsed.data.productId))) return { ok: false, error: mn.cart.errors.unavailable };
  await db()
    .insert(schema.wishlistItems)
    .values({ userId: user.id, productId: parsed.data.productId })
    .onConflictDoNothing();
  refresh();
  return { ok: true, saved: true };
}

const COMPARE_COOKIE_OPTS = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 60 * 60 * 24 * 30,
};

export async function toggleCompareAction(input: { productId: number }): Promise<ToggleResult> {
  const parsed = z.object({ productId }).safeParse(input);
  if (!parsed.success) return { ok: false, error: mn.cart.errors.invalid };
  const current = await getCompareIds();
  const next = toggleCompare(current, parsed.data.productId);
  if (next.result === "full") return { ok: false, error: mn.compare.full(COMPARE_MAX) };
  if (next.result === "added" && !(await productIsActive(parsed.data.productId))) {
    return { ok: false, error: mn.cart.errors.unavailable };
  }
  (await cookies()).set(COMPARE_COOKIE, serializeCompare(next.ids), COMPARE_COOKIE_OPTS);
  refresh();
  return { ok: true, saved: next.result === "added" };
}

export async function clearCompareAction(): Promise<void> {
  (await cookies()).delete(COMPARE_COOKIE);
  refresh();
}
