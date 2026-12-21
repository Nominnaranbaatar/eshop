import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { confirmInvoice } from "@/server/orders/payments";
import { createLiveTestOrder, LIVE_TEST } from "@/server/orders/live-test";
import { cleanup, createUser, deps, FakeGateway, orderState } from "./helpers";

afterAll(cleanup);

describe("100₮ live payment test order", () => {
  it("invoices exactly 100₮ with no shipping, and pays through the normal path", async () => {
    const gw = new FakeGateway();
    const admin = await createUser();
    const { orderId, payment } = await createLiveTestOrder(deps(gw), admin, "99112233");
    expect(payment?.status).toBe("open");

    const { rows } = await db().execute(sql`select total_mnt, shipping_mnt, subtotal_mnt from orders where id = ${orderId}`);
    expect(rows[0]).toMatchObject({ total_mnt: LIVE_TEST.amountMnt, shipping_mnt: 0, subtotal_mnt: LIVE_TEST.amountMnt });

    const st = await orderState(orderId);
    gw.pay(st.invoice_id!);
    expect((await confirmInvoice(deps(gw), st.invoice_id!, "callback")).result).toBe("paid");
    expect((await orderState(orderId)).order_status).toBe("paid");
  });

  it("a new test supersedes an unpaid earlier one", async () => {
    const gw = new FakeGateway();
    const admin = await createUser();
    const a = await createLiveTestOrder(deps(gw), admin, "99112233");
    const b = await createLiveTestOrder(deps(gw), admin, "99112233");
    expect((await orderState(a.orderId)).order_status).toBe("cancelled");
    expect((await orderState(b.orderId)).order_status).toBe("pending");
  });
});
