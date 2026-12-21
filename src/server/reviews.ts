import "server-only";
import { sql } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { displayName, REVIEWABLE_ORDER_STATUSES } from "@/lib/reviews";

export class ReviewError extends Error {
  constructor(readonly code: "not_eligible" | "not_found") {
    super(code);
    this.name = "ReviewError";
  }
}

const statuses = sql.join(REVIEWABLE_ORDER_STATUSES.map((s) => sql`${s}::order_status`), sql`, `);

/** The user received this product in a delivered order. */
export async function canReview(userId: string, productId: number, conn: Tx | ReturnType<typeof db> = db()): Promise<boolean> {
  const { rows } = await conn.execute(sql`
    select 1 from orders o join order_items oi on oi.order_id = o.id
    where o.user_id = ${userId} and oi.product_id = ${productId} and o.status in (${statuses})
    limit 1`);
  return rows.length > 0;
}

export async function getMyReview(userId: string, productId: number) {
  const { rows } = await db().execute(sql`
    select rating, title, body from reviews where user_id = ${userId} and product_id = ${productId}`);
  const r = rows[0] as { rating: number; title: string; body: string } | undefined;
  return r ? { rating: Number(r.rating), title: r.title, body: r.body } : null;
}

/** ratingAvg / ratingCount recomputed from the rows (never incremented), under the product lock. */
export async function recomputeRating(tx: Tx, productId: number) {
  await tx.execute(sql`
    update products p set
      rating_count = s.c,
      rating_avg = coalesce(s.a, 0),
      updated_at = now()
    from (select count(*)::int as c, round(avg(rating)::numeric, 2)::real as a from reviews where product_id = ${productId}) s
    where p.id = ${productId}`);
}

/** One review per user and product: writing again updates it. */
export async function upsertReview(
  user: { id: string; name: string },
  input: { productId: number; rating: number; title: string; body: string },
): Promise<void> {
  await db().transaction(async (tx) => {
    // Serialises concurrent reviews of the same product so the recount is exact.
    const { rows } = await tx.execute(sql`select id from products where id = ${input.productId} for update`);
    if (rows.length === 0) throw new ReviewError("not_found");
    if (!(await canReview(user.id, input.productId, tx))) throw new ReviewError("not_eligible");
    await tx.execute(sql`
      insert into reviews (product_id, user_id, author_name, rating, title, body)
      values (${input.productId}, ${user.id}, ${displayName(user.name)}, ${input.rating}, ${input.title}, ${input.body})
      on conflict (user_id, product_id) do update
        set rating = excluded.rating, title = excluded.title, body = excluded.body,
            author_name = excluded.author_name, updated_at = now()`);
    await recomputeRating(tx, input.productId);
  });
}

export async function deleteReview(userId: string, productId: number): Promise<boolean> {
  return db().transaction(async (tx) => {
    await tx.execute(sql`select id from products where id = ${productId} for update`);
    const { rows } = await tx.execute(sql`delete from reviews where user_id = ${userId} and product_id = ${productId} returning id`);
    if (rows.length) await recomputeRating(tx, productId);
    return rows.length > 0;
  });
}
