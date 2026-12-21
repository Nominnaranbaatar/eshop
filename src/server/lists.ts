import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { db, schema } from "@/db";
import { parseCompareCookie } from "@/lib/compare";

/** Wishlist (signed-in only, DB) and compare list (anyone, cookie). */

export const COMPARE_COOKIE = "maison_compare";

export async function getWishlistIds(userId: string): Promise<number[]> {
  const rows = await db()
    .select({ productId: schema.wishlistItems.productId })
    .from(schema.wishlistItems)
    .where(eq(schema.wishlistItems.userId, userId))
    .orderBy(desc(schema.wishlistItems.createdAt));
  return rows.map((r) => r.productId);
}

export async function isInWishlist(userId: string, productId: number): Promise<boolean> {
  const rows = await db()
    .select({ productId: schema.wishlistItems.productId })
    .from(schema.wishlistItems)
    .where(and(eq(schema.wishlistItems.userId, userId), eq(schema.wishlistItems.productId, productId)))
    .limit(1);
  return rows.length > 0;
}

export async function getCompareIds(): Promise<number[]> {
  return parseCompareCookie((await cookies()).get(COMPARE_COOKIE)?.value);
}
