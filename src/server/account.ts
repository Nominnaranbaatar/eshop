import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { cancelOrderTx } from "@/server/orders/payments";
import { recomputeRating } from "@/server/reviews";

/**
 * Deletes the user's account (Neon Auth's own delete-user endpoint is disabled on the managed
 * service, so the row is removed directly; neon_auth sessions/accounts cascade).
 *
 * - Pending orders are cancelled first, releasing their reserved stock.
 * - Orders stay for accounting with user_id = null (FK ON DELETE SET NULL).
 * - Cart, wishlist and reviews go with the user (FK CASCADE); ratings are recomputed.
 */
export async function deleteAccount(userId: string): Promise<{ productIds: number[] }> {
  return db().transaction(async (tx) => {
    const { rows: pending } = await tx.execute(sql`
      select id from orders where user_id = ${userId} and status = 'pending' order by id for update`);
    for (const o of pending as { id: number }[]) {
      await cancelOrderTx(tx, Number(o.id), "Хэрэглэгч бүртгэлээ устгасан", "customer");
    }

    const { rows: reviewed } = await tx.execute(sql`
      select product_id from reviews where user_id = ${userId} order by product_id`);
    const productIds = (reviewed as { product_id: number }[]).map((r) => Number(r.product_id));
    for (const id of productIds) await tx.execute(sql`select id from products where id = ${id} for update`);

    await tx.execute(sql`delete from neon_auth."user" where id = ${userId}`);
    for (const id of productIds) await recomputeRating(tx, id);
    return { productIds };
  });
}
