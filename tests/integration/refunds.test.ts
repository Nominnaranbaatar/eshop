import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { ordersNeedingReceiptSync, retryFailedReceipt, syncReceipt } from "@/server/ebarimt";
import { AdminOrderError, adminSetStatus, recordRefund } from "@/server/orders/admin";
import { createOrder } from "@/server/orders/payments";
import { addToCart, checkoutData, cleanup, createProduct, createUser, deps, FakeEbarimt, FakeGateway, paidOrder, stockOf } from "./helpers";

afterAll(cleanup);

// Product 120,000 + UB express 15,000 = 135,000.
const TOTAL = 135_000;
let refSeq = 0;
const ref = () => `IT-REF-${Date.now()}-${++refSeq}`;

async function order(orderId: number) {
  const { rows } = await db().execute(sql`select status, refunded_mnt from orders where id = ${orderId}`);
  const r = rows[0] as { status: string; refunded_mnt: number };
  return { status: r.status, refunded: Number(r.refunded_mnt) };
}

async function receipts(orderId: number) {
  const { rows } = await db().execute(sql`
    select idempotency_key, status, amount_mnt, is_current, replaces_id, error, ddtd
    from ebarimt_receipts where order_id = ${orderId} order by id`);
  return rows as { idempotency_key: string; status: string; amount_mnt: number; is_current: boolean; replaces_id: number | null; error: string | null; ddtd: string | null }[];
}

const expectCode = async (p: Promise<unknown>, code: AdminOrderError["code"]) => {
  await expect(p).rejects.toBeInstanceOf(AdminOrderError);
  await expect(p).rejects.toMatchObject({ code });
};

describe("8a. refunds never exceed what is left", () => {
  it("partial → rejected over remaining → exact remainder → nothing left", async () => {
    const { user, orderId } = await paidOrder();
    const admin = user.id;

    // Before delivery a partial refund keeps the fulfillment status.
    await expect(recordRefund(admin, { orderId, amountMnt: 100_000, reason: "хэсэгчилсэн", bankReference: ref(), restock: [] })).resolves.toMatchObject({
      status: "paid",
    });
    await expectCode(recordRefund(admin, { orderId, amountMnt: 35_001, reason: "хэт их", bankReference: ref(), restock: [] }), "exceeds_remaining");
    await expect(recordRefund(admin, { orderId, amountMnt: 35_000, reason: "үлдэгдэл", bankReference: ref(), restock: [] })).resolves.toMatchObject({
      status: "refunded",
    });
    await expectCode(recordRefund(admin, { orderId, amountMnt: 1, reason: "дахин", bankReference: ref(), restock: [] }), "not_refundable");
    expect(await order(orderId)).toEqual({ status: "refunded", refunded: TOTAL });
  });

  it("after delivery a partial refund marks the order partially_refunded and fulfillment stops", async () => {
    const { user, orderId } = await paidOrder();
    await adminSetStatus(user.id, orderId, "processing");
    await recordRefund(user.id, { orderId, amountMnt: 5_000, reason: "гэмтэл", bankReference: ref(), restock: [] });
    expect(await order(orderId)).toEqual({ status: "processing", refunded: 5_000 });
    await adminSetStatus(user.id, orderId, "shipped");
    await adminSetStatus(user.id, orderId, "delivered");
    await recordRefund(user.id, { orderId, amountMnt: 5_000, reason: "буцаалт", bankReference: ref(), restock: [] });
    expect(await order(orderId)).toEqual({ status: "partially_refunded", refunded: 10_000 });
    await expectCode(adminSetStatus(user.id, orderId, "delivered"), "invalid_transition");
  });

  it("two concurrent refunds that together exceed the total: only one is recorded", async () => {
    const { user, orderId } = await paidOrder();
    const results = await Promise.allSettled([
      recordRefund(user.id, { orderId, amountMnt: 80_000, reason: "a", bankReference: ref(), restock: [] }),
      recordRefund(user.id, { orderId, amountMnt: 80_000, reason: "b", bankReference: ref(), restock: [] }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r): r is PromiseRejectedResult => r.status === "rejected")!;
    expect((rejected.reason as AdminOrderError).code).toBe("exceeds_remaining");
    expect((await order(orderId)).refunded).toBe(80_000);
  });

  it("a bank reference can be used once", async () => {
    const { user, orderId } = await paidOrder();
    const r = ref();
    await recordRefund(user.id, { orderId, amountMnt: 1_000, reason: "a", bankReference: r, restock: [] });
    await expectCode(recordRefund(user.id, { orderId, amountMnt: 1_000, reason: "b", bankReference: r, restock: [] }), "duplicate_reference");
    expect((await order(orderId)).refunded).toBe(1_000);
  });

  it("restock per line never exceeds what was bought, and failed refunds change nothing", async () => {
    const { user, orderId, orderItemId, variantId } = await paidOrder({ stock: 5, qty: 2 });
    expect(await stockOf(variantId)).toBe(3);
    await recordRefund(user.id, { orderId, amountMnt: 120_000, reason: "1 буцаав", bankReference: ref(), restock: [{ orderItemId, qty: 1 }] });
    expect(await stockOf(variantId)).toBe(4);
    await expectCode(
      recordRefund(user.id, { orderId, amountMnt: 1_000, reason: "хэт", bankReference: ref(), restock: [{ orderItemId, qty: 2 }] }),
      "restock_exceeds",
    );
    expect(await stockOf(variantId)).toBe(4);
    expect((await order(orderId)).refunded).toBe(120_000);
  });

  it("a pending (unpaid) order cannot be refunded; zero/negative amounts are rejected", async () => {
    const gw = new FakeGateway();
    const user = await createUser();
    const { variantId } = await createProduct({ stock: 3 });
    await addToCart(user.id, variantId, 1);
    const { orderId } = await createOrder(deps(gw), user, checkoutData);
    await expectCode(recordRefund(user.id, { orderId, amountMnt: 1_000, reason: "x", bankReference: ref(), restock: [] }), "not_refundable");
    await expectCode(recordRefund(user.id, { orderId, amountMnt: 0, reason: "x", bankReference: ref(), restock: [] }), "bad_amount");
  });
});

describe("admin status transitions", () => {
  it("rejects skips and backwards moves, allows the fulfillment path", async () => {
    const { user, orderId } = await paidOrder();
    await expectCode(adminSetStatus(user.id, orderId, "delivered"), "invalid_transition");
    await expectCode(adminSetStatus(user.id, orderId, "cancelled"), "invalid_transition");
    await expectCode(adminSetStatus(user.id, orderId, "pending"), "invalid_transition");
    await adminSetStatus(user.id, orderId, "processing");
    await adminSetStatus(user.id, orderId, "shipped", { carrier: "Монгол шуудан", trackingNumber: "MN123" });
    await expectCode(adminSetStatus(user.id, orderId, "processing"), "invalid_transition");
    await adminSetStatus(user.id, orderId, "delivered");
    expect((await order(orderId)).status).toBe("delivered");
  });

  it("admin cancel of a pending order releases the stock", async () => {
    const gw = new FakeGateway();
    const user = await createUser();
    const { variantId } = await createProduct({ stock: 2 });
    await addToCart(user.id, variantId, 2);
    const { orderId } = await createOrder(deps(gw), user, checkoutData);
    expect(await stockOf(variantId)).toBe(0);
    await adminSetStatus(user.id, orderId, "cancelled");
    expect(await stockOf(variantId)).toBe(2);
    await expectCode(adminSetStatus(user.id, orderId, "cancelled"), "invalid_transition");
  });
});

describe("8b. eBarimt", () => {
  it("issues one itemized receipt; repeated syncs do nothing", async () => {
    const { orderId } = await paidOrder();
    const eb = new FakeEbarimt();
    const r = await syncReceipt(eb, orderId);
    expect(r).toMatchObject({ action: "issued", lottery: "LOT", qrData: "QR" });
    await syncReceipt(eb, orderId);
    expect(eb.calls.filter((c) => c.op === "create")).toHaveLength(1);
    expect(eb.liveReceipts).toHaveLength(1);
    expect(JSON.parse(eb.liveReceipts[0]!.body).items).toHaveLength(2); // product + shipping
    expect(await receipts(orderId)).toMatchObject([{ status: "issued", amount_mnt: TOTAL, is_current: true }]);
  });

  it("RESULT_UNKNOWN is resent with the SAME key: no duplicate receipt", async () => {
    const { orderId } = await paidOrder();
    const eb = new FakeEbarimt();
    eb.createPlan = ["result_unknown_after_issue"];
    expect(await syncReceipt(eb, orderId)).toMatchObject({ action: "pending", error: "RESULT_UNKNOWN" });
    expect(await receipts(orderId)).toMatchObject([{ status: "result_unknown", ddtd: null }]);

    const again = await syncReceipt(eb, orderId);
    expect(again.action).toBe("issued");
    expect(again.lottery).toBeNull(); // replayed answer: lottery only came the first time
    const keys = eb.calls.filter((c) => c.op === "create").map((c) => c.key);
    expect(keys).toEqual([`ebarimt-${orderId}-1`, `ebarimt-${orderId}-1`]);
    expect(eb.liveReceipts).toHaveLength(1);
  });

  it("timeouts are retried with the same key", async () => {
    const { orderId } = await paidOrder();
    const eb = new FakeEbarimt();
    eb.createPlan = ["timeout"];
    expect((await syncReceipt(eb, orderId)).action).toBe("pending");
    expect((await ordersNeedingReceiptSync(500)).includes(orderId)).toBe(true);
    expect((await syncReceipt(eb, orderId)).action).toBe("issued");
    expect(new Set(eb.calls.map((c) => c.key)).size).toBe(1);
  });

  it("no resend after the 24 h same-key window: needs a person", async () => {
    const { orderId } = await paidOrder();
    const eb = new FakeEbarimt();
    eb.createPlan = ["timeout"];
    await syncReceipt(eb, orderId);
    await db().execute(sql`update ebarimt_receipts set created_at = now() - interval '23 hours 5 minutes' where order_id = ${orderId}`);
    expect(await syncReceipt(eb, orderId)).toMatchObject({ action: "failed", error: "RESULT_UNKNOWN_EXPIRED" });
    expect(eb.calls).toHaveLength(1);
  });

  it("permanent errors stop; admin retry uses a fresh key", async () => {
    const { user, orderId } = await paidOrder();
    const eb = new FakeEbarimt();
    eb.createPlan = [{ code: "INSUFFICIENT_BALANCE", status: 402 }];
    expect(await syncReceipt(eb, orderId)).toMatchObject({ action: "failed", error: "INSUFFICIENT_BALANCE" });
    expect((await syncReceipt(eb, orderId)).action).toBe("failed");
    expect(eb.calls).toHaveLength(1); // not hammered
    expect((await retryFailedReceipt(eb, orderId, user.id)).action).toBe("issued");
    expect(eb.calls.map((c) => c.key)).toEqual([`ebarimt-${orderId}-1`, `ebarimt-${orderId}-2`]);
  });

  it("partial refund returns the receipt and re-issues the remainder; full refund leaves none", async () => {
    const { user, orderId } = await paidOrder();
    const eb = new FakeEbarimt();
    await syncReceipt(eb, orderId);

    await recordRefund(user.id, { orderId, amountMnt: 35_000, reason: "хэсэг", bankReference: ref(), restock: [] });
    await syncReceipt(eb, orderId);
    const after1 = await receipts(orderId);
    expect(after1).toMatchObject([
      { status: "cancelled", is_current: false, amount_mnt: TOTAL },
      { status: "issued", is_current: true, amount_mnt: 100_000, idempotency_key: `ebarimt-${orderId}-2` },
    ]);
    expect(after1[1]!.replaces_id).not.toBeNull();
    expect(eb.liveReceipts).toHaveLength(1);

    await recordRefund(user.id, { orderId, amountMnt: 100_000, reason: "бүтэн", bankReference: ref(), restock: [] });
    eb.returnPlan = [{ code: "ALREADY_RETURNED", status: 409 }]; // returned elsewhere already: still fine
    await syncReceipt(eb, orderId);
    expect((await receipts(orderId)).filter((r) => r.is_current)).toHaveLength(0);
  });

  it("a failed return is retried later, the new receipt waits for it", async () => {
    const { user, orderId } = await paidOrder();
    const eb = new FakeEbarimt();
    await syncReceipt(eb, orderId);
    await recordRefund(user.id, { orderId, amountMnt: 5_000, reason: "x", bankReference: ref(), restock: [] });
    eb.returnPlan = [{ code: "THIRD_PARTY", status: 424 }];
    expect((await syncReceipt(eb, orderId)).action).toBe("pending");
    expect((await receipts(orderId)).filter((r) => r.is_current)).toMatchObject([{ status: "issued", amount_mnt: TOTAL }]);
    await syncReceipt(eb, orderId);
    expect((await receipts(orderId)).filter((r) => r.is_current)).toMatchObject([{ status: "issued", amount_mnt: TOTAL - 5_000 }]);
  });
});
