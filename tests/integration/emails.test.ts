import { sql } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db";
import { setEmailTransportForTests, type SendInput, type SendResult } from "@/server/email/send";
import { alertAdmin, sendOrderConfirmation, sendStatusEmail, sweepConfirmations } from "@/server/email/orders";
import { deliverLottery } from "@/server/orders/after-paid";
import { createOrder } from "@/server/orders/payments";
import { addToCart, checkoutData, cleanup, createProduct, createUser, deps, FakeGateway, paidOrder } from "./helpers";

let sent: SendInput[] = [];
let fail = false;
beforeEach(() => {
  sent = [];
  fail = false;
  setEmailTransportForTests(async (input): Promise<SendResult> => {
    if (fail) return { ok: false, code: "HTTP_500", retryable: true };
    sent.push(input);
    return { ok: true, id: `em_${sent.length}` };
  });
});
afterEach(() => setEmailTransportForTests(null));
afterAll(cleanup);

const forOrder = (id: number) => sent.filter((s) => s.idempotencyKey.startsWith(`order-${id}-`));
const confirmationSentAt = async (id: number) =>
  ((await db().execute(sql`select confirmation_sent_at from orders where id = ${id}`)).rows[0] as { confirmation_sent_at: unknown })
    .confirmation_sent_at;

describe("order emails", () => {
  it("confirmation goes out once, to the order email, and is recorded", async () => {
    const { orderId, user } = await paidOrder();
    expect(await sendOrderConfirmation(orderId)).toBe("sent");
    expect(await sendOrderConfirmation(orderId)).toBe("already");
    const mails = forOrder(orderId);
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: user.email, idempotencyKey: `order-${orderId}-confirmation`, tag: "order_confirmation" });
    expect(mails[0].content.subject).toContain(`ORD-${orderId}`);
    expect(await confirmationSentAt(orderId)).not.toBeNull();
    const { rows } = await db().execute(sql`select count(*)::int as n from order_events where order_id = ${orderId} and type = 'email'`);
    expect((rows[0] as { n: number }).n).toBe(1);
  });

  it("an unpaid order gets no confirmation", async () => {
    const user = await createUser();
    const { variantId } = await createProduct({ stock: 3 });
    await addToCart(user.id, variantId, 1);
    const { orderId } = await createOrder(deps(new FakeGateway()), user, checkoutData);
    expect(await sendOrderConfirmation(orderId)).toBe("skipped");
    expect(forOrder(orderId)).toHaveLength(0);
  });

  it("a failed send stays unsent and the cron sweep delivers it later", async () => {
    const { orderId } = await paidOrder();
    fail = true;
    expect(await sendOrderConfirmation(orderId)).toBe("failed");
    expect(await confirmationSentAt(orderId)).toBeNull();

    fail = false;
    await sweepConfirmations({ limit: 100 });
    expect(forOrder(orderId)).toHaveLength(0); // waits 5 minutes for the after() path

    await db().execute(sql`update orders set paid_at = now() - interval '10 minutes' where id = ${orderId}`);
    await sweepConfirmations({ limit: 100 });
    expect(forOrder(orderId)).toHaveLength(1);
    expect(await confirmationSentAt(orderId)).not.toBeNull();
  });

  it("the eBarimt lottery number rides in the confirmation, or in its own email afterwards", async () => {
    const a = await paidOrder();
    await deliverLottery(a.orderId, { action: "issued", lottery: "LOT12345", qrData: "QR" });
    expect(forOrder(a.orderId).map((m) => m.tag)).toEqual(["order_confirmation"]);
    expect(forOrder(a.orderId)[0].content.text).toContain("LOT12345");

    const b = await paidOrder();
    await sendOrderConfirmation(b.orderId);
    await deliverLottery(b.orderId, { action: "issued", lottery: "LOT67890", qrData: "QR" });
    const tags = forOrder(b.orderId).map((m) => m.tag);
    expect(tags).toEqual(["order_confirmation", "ebarimt_receipt"]);
    expect(forOrder(b.orderId)[1].content.html).toContain("LOT67890");
    expect(forOrder(b.orderId)[1].idempotencyKey).not.toContain("LOT67890");

    // Replays carry no lottery: nothing to send.
    await deliverLottery(b.orderId, { action: "issued", lottery: null, qrData: null });
    expect(forOrder(b.orderId)).toHaveLength(2);
  });

  it("shipped email only when the order really is shipped, with tracking", async () => {
    const { orderId } = await paidOrder();
    expect(await sendStatusEmail(orderId, "shipped")).toBe(false);
    await db().execute(sql`update orders set status = 'shipped', carrier = 'Монгол Шуудан', tracking_number = 'MS123' where id = ${orderId}`);
    expect(await sendStatusEmail(orderId, "shipped")).toBe(true);
    const [mail] = forOrder(orderId);
    expect(mail.idempotencyKey).toBe(`order-${orderId}-shipped`);
    expect(mail.content.text).toContain("MS123");
  });

  it("admin alerts go to ADMIN_ALERT_EMAIL and never carry the customer email", async () => {
    const { orderId, user } = await paidOrder();
    const prev = process.env.ADMIN_ALERT_EMAIL;
    process.env.ADMIN_ALERT_EMAIL = "ops@example.com";
    try {
      await alertAdmin("AMOUNT_MISMATCH", "Төлсөн дүн таарахгүй.", orderId);
    } finally {
      if (prev === undefined) delete process.env.ADMIN_ALERT_EMAIL;
      else process.env.ADMIN_ALERT_EMAIL = prev;
    }
    const alert = sent.find((s) => s.tag === "admin_alert")!;
    expect(alert.to).toBe("ops@example.com");
    expect(alert.idempotencyKey).toBe(`alert-AMOUNT_MISMATCH-order-${orderId}`);
    expect(alert.content.html).not.toContain(user.email);
  });
});
