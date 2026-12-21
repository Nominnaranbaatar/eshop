import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { deleteAccount } from "@/server/account";
import { createOrder } from "@/server/orders/payments";
import { deleteReview, ReviewError, upsertReview } from "@/server/reviews";
import { addToCart, checkoutData, cleanup, createProduct, createUser, deps, FakeGateway, paidOrder, stockOf } from "./helpers";

afterAll(cleanup);

async function deliver(orderId: number) {
  await db().execute(sql`update orders set status = 'delivered' where id = ${orderId}`);
}

async function rating(productId: number) {
  const { rows } = await db().execute(sql`select rating_avg, rating_count from products where id = ${productId}`);
  const r = rows[0] as { rating_avg: number; rating_count: number };
  return { avg: Number(r.rating_avg), count: Number(r.rating_count) };
}

async function productOf(variantId: number) {
  const { rows } = await db().execute(sql`select product_id from product_variants where id = ${variantId}`);
  return Number((rows[0] as { product_id: number }).product_id);
}

const body = "Чанар нь маш сайн, баярлалаа.";

describe("reviews: only after delivery", () => {
  it("rejects a review while the order is paid but not delivered, and with no order at all", async () => {
    const { user, variantId } = await paidOrder();
    const productId = await productOf(variantId);
    const u = { id: user.id, name: "Hannah Wilson" };
    await expect(upsertReview(u, { productId, rating: 5, title: "", body })).rejects.toMatchObject({ code: "not_eligible" });

    const stranger = await createUser();
    await expect(upsertReview({ id: stranger.id, name: "X" }, { productId, rating: 1, title: "", body })).rejects.toBeInstanceOf(ReviewError);
    expect(await rating(productId)).toEqual({ avg: 0, count: 0 });
  });

  it("delivered buyer can review; writing again updates; ratings are recomputed", async () => {
    const a = await paidOrder();
    const productId = await productOf(a.variantId);
    await deliver(a.orderId);
    await upsertReview({ id: a.user.id, name: "Hannah Wilson" }, { productId, rating: 2, title: "Дунд", body });
    expect(await rating(productId)).toEqual({ avg: 2, count: 1 });
    await upsertReview({ id: a.user.id, name: "Hannah Wilson" }, { productId, rating: 4, title: "Сайн", body });
    expect(await rating(productId)).toEqual({ avg: 4, count: 1 });

    const { rows } = await db().execute(sql`select author_name from reviews where product_id = ${productId}`);
    expect(rows).toEqual([{ author_name: "Hannah W." }]);

    // A second delivered buyer of the same product.
    const b = await createUser();
    await addToCart(b.id, a.variantId, 1);
    const gw = new FakeGateway();
    const { orderId } = await createOrder(deps(gw), b, checkoutData);
    await deliver(orderId);
    await upsertReview({ id: b.id, name: "Бат Болд" }, { productId, rating: 5, title: "", body });
    expect(await rating(productId)).toEqual({ avg: 4.5, count: 2 });

    expect(await deleteReview(a.user.id, productId)).toBe(true);
    expect(await rating(productId)).toEqual({ avg: 5, count: 1 });
  });

  it("a fully refunded order no longer qualifies", async () => {
    const { user, orderId, variantId } = await paidOrder();
    await db().execute(sql`update orders set status = 'refunded' where id = ${orderId}`);
    await expect(upsertReview({ id: user.id, name: "A B" }, { productId: await productOf(variantId), rating: 5, title: "", body })).rejects.toMatchObject({
      code: "not_eligible",
    });
  });
});

describe("account deletion", () => {
  it("keeps orders (user_id null), releases pending stock, removes reviews and recounts ratings", async () => {
    const paid = await paidOrder();
    const productId = await productOf(paid.variantId);
    await deliver(paid.orderId);
    await upsertReview({ id: paid.user.id, name: "Del User" }, { productId, rating: 3, title: "", body });

    // Same user also has a pending order holding stock.
    const { variantId: v2 } = await createProduct({ stock: 4 });
    await addToCart(paid.user.id, v2, 2);
    const { orderId: pendingId } = await createOrder(deps(new FakeGateway()), paid.user, checkoutData);
    expect(await stockOf(v2)).toBe(2);

    const res = await deleteAccount(paid.user.id);
    expect(res.productIds).toEqual([productId]);

    expect(await stockOf(v2)).toBe(4);
    const { rows: orders } = await db().execute(sql`
      select id, user_id, status from orders where id in (${paid.orderId}, ${pendingId}) order by id`);
    expect(orders).toEqual([
      { id: paid.orderId, user_id: null, status: "delivered" },
      { id: pendingId, user_id: null, status: "cancelled" },
    ]);
    expect(await rating(productId)).toEqual({ avg: 0, count: 0 });
    const { rows: u } = await db().execute(sql`select 1 from neon_auth."user" where id = ${paid.user.id}`);
    expect(u).toHaveLength(0);
    const { rows: s } = await db().execute(sql`select 1 from neon_auth.session where "userId" = ${paid.user.id}`);
    expect(s).toHaveLength(0);
  });
});
