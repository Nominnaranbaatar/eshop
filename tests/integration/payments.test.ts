import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import {
  cancelOrderByCustomer,
  CheckoutError,
  confirmInvoice,
  createOrder,
  ensureInvoice,
  markPaid,
  reconcile,
} from "@/server/orders/payments";
import {
  addToCart,
  ageCreatingPayment,
  cartQty,
  checkoutData,
  cleanup,
  createProduct,
  createUser,
  deps,
  expireHold,
  FakeGateway,
  orderState,
  stockOf,
} from "./helpers";

afterAll(cleanup);

async function setup(stock = 5, qty = 1) {
  const gw = new FakeGateway();
  const user = await createUser();
  const { variantId } = await createProduct({ stock });
  await addToCart(user.id, variantId, qty);
  return { gw, user, variantId };
}

describe("1. last item bought concurrently", () => {
  it("exactly one order succeeds and stock never goes negative", async () => {
    const gw = new FakeGateway();
    const { variantId } = await createProduct({ stock: 1 });
    const buyers = await Promise.all([createUser(), createUser(), createUser()]);
    for (const b of buyers) await addToCart(b.id, variantId, 1);

    const results = await Promise.allSettled(buyers.map((b) => createOrder(deps(gw), b, checkoutData)));
    const ok = results.filter((r) => r.status === "fulfilled");
    const failed = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");

    expect(ok).toHaveLength(1);
    expect(failed).toHaveLength(2);
    for (const f of failed) {
      expect(f.reason).toBeInstanceOf(CheckoutError);
      expect((f.reason as CheckoutError).code).toBe("out_of_stock");
    }
    expect(await stockOf(variantId)).toBe(0);
  });

  it("a double submit reuses the same pending order", async () => {
    const { gw, user } = await setup();
    const [a, b] = await Promise.all([createOrder(deps(gw), user, checkoutData), createOrder(deps(gw), user, checkoutData)]);
    expect(a.orderId).toBe(b.orderId);
    expect(gw.invoiceCount).toBe(1);
  });
});

describe("2. duplicate callbacks / callback racing polling", () => {
  it("the order is settled exactly once", async () => {
    const { gw, user, variantId } = await setup(5, 2);
    const { orderId } = await createOrder(deps(gw), user, checkoutData);
    const { invoice_id } = await orderState(orderId);
    gw.pay(invoice_id!);

    const results = await Promise.all([
      confirmInvoice(deps(gw), invoice_id!, "callback"),
      confirmInvoice(deps(gw), invoice_id!, "callback"),
      confirmInvoice(deps(gw), invoice_id!, "poll"),
      confirmInvoice(deps(gw), invoice_id!, "cron"),
    ]);
    const settled = results.filter((r) => r.result === "paid");
    expect(settled).toHaveLength(1);

    const s = await orderState(orderId);
    expect(s).toMatchObject({ order_status: "paid", payment_status: "paid" });
    const { rows } = await db().execute(sql`
      select count(*)::int as n from payment_events where invoice_id = ${invoice_id} and type = 'paid'`);
    expect((rows[0] as { n: number }).n).toBe(1);
    expect(await stockOf(variantId)).toBe(3); // reserved once, not twice
    expect(await cartQty(user.id)).toBe(0); // bought lines left the cart
  });
});

describe("3. amount mismatch never marks paid", () => {
  it("flags amount_mismatch and keeps the order pending", async () => {
    const { gw, user } = await setup();
    const { orderId } = await createOrder(deps(gw), user, checkoutData);
    const { invoice_id } = await orderState(orderId);
    gw.pay(invoice_id!);
    gw.reportedAmount = 100; // Verify.MN says 100₮ were paid

    const res = await confirmInvoice(deps(gw), invoice_id!, "callback");
    expect(res.result).toBe("amount_mismatch");
    expect(await orderState(orderId)).toMatchObject({ order_status: "pending", payment_status: "amount_mismatch" });
  });

  it("an invoice that is not PAID cannot be applied", async () => {
    const { gw, user } = await setup();
    const { orderId } = await createOrder(deps(gw), user, checkoutData);
    const s = await orderState(orderId);
    const inv = await gw.getInvoice(s.invoice_id!); // still OPEN
    expect(await markPaid(s.payment_id, inv, "callback")).toBe("noop");
    expect((await orderState(orderId)).order_status).toBe("pending");
  });
});

describe("4. callback never arrives", () => {
  it("cron reconciliation confirms the payment", async () => {
    const { gw, user } = await setup();
    const { orderId } = await createOrder(deps(gw), user, checkoutData);
    const { invoice_id } = await orderState(orderId);
    gw.pay(invoice_id!);

    const summary = await reconcile(deps(gw));
    expect(summary.paid).toBeGreaterThanOrEqual(1);
    expect((await orderState(orderId)).order_status).toBe("paid");
  });
});

describe("5. invoice creation timeouts", () => {
  it("retries with the same key and creates exactly one invoice", async () => {
    const { gw, user } = await setup();
    // 1st: Verify.MN created it but the response was lost; 2nd: timeout; 3rd: same invoice returned.
    gw.createPlan = ["timeout_after_create", "timeout", "ok"];
    const { orderId, payment } = await createOrder(deps(gw), user, checkoutData);

    expect(payment).toEqual({ status: "open" });
    expect(gw.createCalls).toBe(3);
    expect(gw.invoiceCount).toBe(1);
    expect((await orderState(orderId)).payment_status).toBe("open");
  });
});

describe("6. expiry, cancellation, late payment", () => {
  it("hold expiry releases stock", async () => {
    const { gw, user, variantId } = await setup(3);
    const { orderId } = await createOrder(deps(gw), user, checkoutData);
    expect(await stockOf(variantId)).toBe(2);
    await expireHold(orderId);
    await reconcile(deps(gw));
    expect((await orderState(orderId)).order_status).toBe("cancelled");
    expect(await stockOf(variantId)).toBe(3);
  });

  it("late payment re-reserves stock when available", async () => {
    const { gw, user, variantId } = await setup(3);
    const { orderId } = await createOrder(deps(gw), user, checkoutData);
    await expireHold(orderId);
    await reconcile(deps(gw));
    const { invoice_id } = await orderState(orderId);
    gw.pay(invoice_id!);

    const res = await confirmInvoice(deps(gw), invoice_id!, "callback");
    expect(res.result).toBe("paid_late");
    expect((await orderState(orderId)).order_status).toBe("paid");
    expect(await stockOf(variantId)).toBe(2);
  });

  it("late payment without stock becomes paid_needs_refund", async () => {
    const { gw, user, variantId } = await setup(1);
    const { orderId } = await createOrder(deps(gw), user, checkoutData);
    await expireHold(orderId);
    await reconcile(deps(gw));
    // Someone else buys the released last item.
    const other = await createUser();
    await addToCart(other.id, variantId, 1);
    await createOrder(deps(gw), other, checkoutData);
    expect(await stockOf(variantId)).toBe(0);

    const { invoice_id } = await orderState(orderId);
    gw.pay(invoice_id!);
    const res = await confirmInvoice(deps(gw), invoice_id!, "callback");
    expect(res.result).toBe("needs_refund");
    expect(await orderState(orderId)).toMatchObject({ order_status: "cancelled", payment_status: "paid_needs_refund" });
    expect(await stockOf(variantId)).toBe(0);
  });

  it("an expired invoice cancels the pending order", async () => {
    const { gw, user, variantId } = await setup(2);
    const { orderId } = await createOrder(deps(gw), user, checkoutData);
    const { invoice_id } = await orderState(orderId);
    gw.expire(invoice_id!);
    const res = await confirmInvoice(deps(gw), invoice_id!, "poll");
    expect(res.result).toBe("expired");
    expect(await orderState(orderId)).toMatchObject({ order_status: "cancelled", payment_status: "expired" });
    expect(await stockOf(variantId)).toBe(2);
  });

  it("customer can cancel only their own pending order", async () => {
    const { gw, user, variantId } = await setup(2);
    const { orderId } = await createOrder(deps(gw), user, checkoutData);
    const stranger = await createUser();
    expect(await cancelOrderByCustomer(stranger.id, orderId)).toBe(false);
    expect(await cancelOrderByCustomer(user.id, orderId)).toBe(true);
    expect(await cancelOrderByCustomer(user.id, orderId)).toBe(false);
    expect(await stockOf(variantId)).toBe(2);
  });
});

describe("7. Verify.MN unavailable", () => {
  it("keeps retrying, then fails cleanly and releases stock", async () => {
    const { gw, user, variantId } = await setup(2);
    gw.createPlan = Array(10).fill({ code: "UNAVAILABLE", status: 503 });
    const { orderId, payment } = await createOrder(deps(gw), user, checkoutData);
    expect(payment).toMatchObject({ status: "creating" });
    expect((await orderState(orderId)).order_status).toBe("pending");

    // 16 minutes later the cron gives up.
    const s = await orderState(orderId);
    await ageCreatingPayment(s.payment_id, 16);
    await reconcile(deps(gw));
    expect(await orderState(orderId)).toMatchObject({ order_status: "cancelled", payment_status: "create_failed" });
    expect(await stockOf(variantId)).toBe(2);
  });

  it("a definitive error (insufficient balance) fails immediately", async () => {
    const { gw, user, variantId } = await setup(2);
    gw.createPlan = [{ code: "INSUFFICIENT_BALANCE", status: 402 }];
    const { orderId, payment } = await createOrder(deps(gw), user, checkoutData);
    expect(payment).toEqual({ status: "create_failed", code: "INSUFFICIENT_BALANCE" });
    expect(gw.createCalls).toBe(1);
    expect((await orderState(orderId)).order_status).toBe("cancelled");
    expect(await stockOf(variantId)).toBe(2);
  });

  it("a recovered invoice after a stuck create goes open", async () => {
    const { gw, user } = await setup(2);
    gw.createPlan = Array(3).fill("timeout");
    const { orderId } = await createOrder(deps(gw), user, checkoutData);
    const s = await orderState(orderId);
    await ageCreatingPayment(s.payment_id, 3);
    expect(await ensureInvoice(deps(gw), s.payment_id, { attempts: 1 })).toEqual({ status: "open" });
    expect(gw.invoiceCount).toBe(1);
  });
});
