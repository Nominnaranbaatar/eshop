import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { checkoutSchema, type CheckoutData } from "@/lib/checkout/order";
import { receiptPayload } from "@/lib/ebarimt";
import {
  VerifyError,
  type CreateInvoiceBody,
  type CreateReceiptBody,
  type EbarimtGateway,
  type Invoice,
  type QpayGateway,
  type Receipt,
} from "@/lib/verifymn/types";
import type { PaymentDeps } from "@/server/orders/payments";

/* ───────────── fake Verify.MN with failure injection ───────────── */

type FakeInvoice = Invoice & { key: string; body: string };

export class FakeGateway implements QpayGateway {
  readonly mode = "fake" as const;
  readonly invoices = new Map<string, FakeInvoice>();
  createCalls = 0;
  getCalls = 0;
  /** Each entry is consumed by one createInvoice call. */
  createPlan: ("ok" | "timeout_after_create" | "timeout" | { code: string; status: number })[] = [];
  getPlan: ("ok" | { code: string; status: number })[] = [];
  /** Override the amount Verify.MN reports (amount mismatch scenarios). */
  reportedAmount: number | null = null;

  async createInvoice(body: CreateInvoiceBody, { idempotencyKey }: { idempotencyKey: string }) {
    this.createCalls++;
    const step = this.createPlan.shift() ?? "ok";
    if (typeof step === "object") throw new VerifyError(step.code, step.status, "injected");
    if (step === "timeout") throw new VerifyError("TIMEOUT", 0, "injected timeout");

    const raw = JSON.stringify(body);
    let inv = [...this.invoices.values()].find((i) => i.key === idempotencyKey);
    if (inv && inv.body !== raw) throw new VerifyError("IDEMPOTENCY_CONFLICT", 422, "different body");
    if (!inv) {
      const id = `FAKE-${randomUUID()}`;
      inv = {
        key: idempotencyKey,
        body: raw,
        invoiceId: id,
        status: "OPEN",
        amount: body.amount,
        description: body.description,
        qrText: `FAKE:${id}`,
        qrImage: "",
        urls: [],
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        paidAt: null,
      };
      this.invoices.set(id, inv);
    }
    if (step === "timeout_after_create") throw new VerifyError("TIMEOUT", 0, "injected timeout after create");
    return this.view(inv);
  }

  async getInvoice(invoiceId: string) {
    this.getCalls++;
    const step = this.getPlan.shift() ?? "ok";
    if (typeof step === "object") throw new VerifyError(step.code, step.status, "injected");
    const inv = this.invoices.get(invoiceId);
    if (!inv) throw new VerifyError("NOT_FOUND", 404, "not found");
    return this.view(inv);
  }

  private view(inv: FakeInvoice): Invoice {
    const { invoiceId, status, amount, description, qrText, qrImage, urls, expiresAt, paidAt } = inv;
    return { invoiceId, status, description, qrText, qrImage, urls, expiresAt, paidAt, amount: this.reportedAmount ?? amount };
  }

  /** Number of distinct invoices Verify.MN would have created. */
  get invoiceCount() {
    return this.invoices.size;
  }

  pay(invoiceId: string) {
    const inv = this.invoices.get(invoiceId)!;
    inv.status = "PAID";
    inv.paidAt = new Date().toISOString();
  }

  expire(invoiceId: string) {
    this.invoices.get(invoiceId)!.status = "EXPIRED";
  }
}

/* ───────────── fake eBarimt ───────────── */

type Step = "ok" | "result_unknown_after_issue" | "timeout" | { code: string; status: number };

export class FakeEbarimt implements EbarimtGateway {
  readonly mode = "fake" as const;
  /** key → issued receipt (what eBarimt really holds). */
  readonly byKey = new Map<string, { body: string; ddtd: string; returned: boolean }>();
  readonly calls: { op: "create" | "return"; key?: string; ddtd?: string }[] = [];
  createPlan: Step[] = [];
  returnPlan: Step[] = [];
  private seq = 0;

  async createReceipt(body: CreateReceiptBody, { idempotencyKey }: { idempotencyKey: string }): Promise<Receipt> {
    this.calls.push({ op: "create", key: idempotencyKey });
    const step = this.createPlan.shift() ?? "ok";
    if (typeof step === "object") throw new VerifyError(step.code, step.status, "injected");
    if (step === "timeout") throw new VerifyError("TIMEOUT", 0, "injected");
    const raw = receiptPayload(body);
    let r = this.byKey.get(idempotencyKey);
    if (r && r.body !== raw) throw new VerifyError("IDEMPOTENCY_CONFLICT", 422, "different body");
    const fresh = !r;
    if (!r) {
      r = { body: raw, ddtd: `${Date.now()}${String(++this.seq).padStart(4, "0")}${randomUUID().replace(/\D/g, "")}`.slice(0, 33).padEnd(33, "0"), returned: false };
      this.byKey.set(idempotencyKey, r);
    }
    // Receipt exists at eBarimt but the answer got lost.
    if (step === "result_unknown_after_issue") throw new VerifyError("RESULT_UNKNOWN", 424, "injected");
    return { ddtd: r.ddtd, status: "ISSUED", amount: body.amount, vat: Math.round((body.amount * 10) / 110), lottery: fresh ? "LOT" : null, qrData: fresh ? "QR" : null, date: new Date().toISOString() };
  }

  async returnReceipt(ddtd: string) {
    this.calls.push({ op: "return", ddtd });
    const step = this.returnPlan.shift() ?? "ok";
    if (typeof step === "object") throw new VerifyError(step.code, step.status, "injected");
    if (step === "timeout") throw new VerifyError("TIMEOUT", 0, "injected");
    const r = [...this.byKey.values()].find((x) => x.ddtd === ddtd);
    if (!r) throw new VerifyError("NOT_FOUND", 404, "not found");
    if (r.returned) throw new VerifyError("ALREADY_RETURNED", 409, "already");
    r.returned = true;
    return { ddtd, status: "RETURNED" as const };
  }

  /** Receipts currently valid at eBarimt. */
  get liveReceipts() {
    return [...this.byKey.values()].filter((r) => !r.returned);
  }
}

export function deps(gw: QpayGateway): PaymentDeps {
  return { gw, appUrl: "https://shop.test", retryDelaysMs: [1, 1, 1] };
}

/* ───────────── fixtures (cleaned up in afterAll) ───────────── */

const created = { users: [] as string[], emails: [] as string[], products: [] as number[] };

export async function createUser(): Promise<{ id: string; email: string }> {
  const email = `it-${randomUUID().slice(0, 8)}@example.com`;
  const { rows } = await db().execute(sql`
    insert into neon_auth."user" (name, email, "emailVerified") values ('Integration Test', ${email}, false) returning id`);
  const id = (rows[0] as { id: string }).id;
  created.users.push(id);
  created.emails.push(email);
  return { id, email };
}

export async function createProduct(opts: { stock: number; priceMnt?: number }): Promise<{ productId: number; variantId: number }> {
  const slug = `it-${randomUUID().slice(0, 8)}`;
  const { rows: cat } = await db().execute(sql`select id from categories order by id limit 1`);
  const { rows: p } = await db().execute(sql`
    insert into products (slug, name, category_id, status) values (${slug}, ${"Тест бараа " + slug}, ${(cat[0] as { id: number }).id}, 'active')
    returning id`);
  const productId = Number((p[0] as { id: number }).id);
  created.products.push(productId);
  const { rows: v } = await db().execute(sql`
    insert into product_variants (product_id, sku, price_mnt, stock) values (${productId}, ${slug.toUpperCase()}, ${opts.priceMnt ?? 120_000}, ${opts.stock})
    returning id`);
  return { productId, variantId: Number((v[0] as { id: number }).id) };
}

export async function addToCart(userId: string, variantId: number, qty = 1) {
  const { rows } = await db().execute(sql`
    insert into carts (user_id) values (${userId}) on conflict (user_id) do update set updated_at = now() returning id`);
  const cartId = (rows[0] as { id: string }).id;
  await db().execute(sql`
    insert into cart_items (cart_id, variant_id, qty) values (${cartId}, ${variantId}, ${qty})
    on conflict (cart_id, variant_id) do update set qty = excluded.qty`);
}

export async function stockOf(variantId: number): Promise<number> {
  const { rows } = await db().execute(sql`select stock from product_variants where id = ${variantId}`);
  return Number((rows[0] as { stock: number }).stock);
}

export async function orderState(orderId: number) {
  const { rows } = await db().execute(sql`
    select o.status as order_status, p.status as payment_status, p.invoice_id, p.id as payment_id
    from orders o left join payments p on p.order_id = o.id where o.id = ${orderId} order by p.id desc limit 1`);
  return rows[0] as { order_status: string; payment_status: string | null; invoice_id: string | null; payment_id: number };
}

export async function cartQty(userId: string): Promise<number> {
  const { rows } = await db().execute(sql`
    select coalesce(sum(ci.qty), 0)::int as n from cart_items ci join carts c on c.id = ci.cart_id where c.user_id = ${userId}`);
  return Number((rows[0] as { n: number }).n);
}

/** Pretend the 30-minute hold is over. */
export async function expireHold(orderId: number) {
  await db().execute(sql`update orders set hold_expires_at = now() - interval '1 minute' where id = ${orderId}`);
}

export async function ageCreatingPayment(paymentId: number, minutes: number) {
  await db().execute(sql`update payments set created_at = now() - make_interval(mins => ${minutes}) where id = ${paymentId}`);
}

export const checkoutData: CheckoutData = checkoutSchema.parse({
  fullName: "Интеграц Тест",
  phone: "99112233",
  province: "Улаанбаатар",
  district: "Баянгол",
  khoroo: "1-р хороо",
  line: "Тест хаяг",
  shippingMethod: "ub_express",
  ebarimtRecipient: "citizen",
});

export async function cleanup() {
  const users = created.users.splice(0);
  const emails = created.emails.splice(0);
  const products = created.products.splice(0);
  if (users.length > 0) {
    const ids = sql.join(users.map((u) => sql`${u}::uuid`), sql`, `);
    const mails = sql.join(emails.map((e) => sql`${e}`), sql`, `);
    // Also orders whose user was deleted (user_id set null): matched by their email.
    const orderIds = sql`(select id from orders where user_id in (${ids}) or email in (${mails}))`;
    await db().execute(sql`delete from refunds where order_id in ${orderIds}`);
    await db().execute(sql`delete from ebarimt_receipts where order_id in ${orderIds}`);
    await db().execute(sql`delete from payment_events where payment_id in (select id from payments where order_id in ${orderIds})`);
    await db().execute(sql`delete from payments where order_id in ${orderIds}`);
    await db().execute(sql`delete from orders where id in ${orderIds}`);
    await db().execute(sql`delete from neon_auth."user" where id in (${ids})`);
  }
  if (products.length > 0) {
    const ids = sql.join(products.map((p) => sql`${p}`), sql`, `);
    await db().execute(sql`delete from products where id in (${ids})`);
  }
}

/** Checkout → invoice → paid, ready for refunds / receipts. */
export async function paidOrder(opts: { stock?: number; qty?: number; priceMnt?: number } = {}) {
  const gw = new FakeGateway();
  const user = await createUser();
  const { variantId } = await createProduct({ stock: opts.stock ?? 5, priceMnt: opts.priceMnt });
  await addToCart(user.id, variantId, opts.qty ?? 1);
  const { createOrder, confirmInvoice } = await import("@/server/orders/payments");
  const { orderId } = await createOrder(deps(gw), user, checkoutData);
  const st = await orderState(orderId);
  gw.pay(st.invoice_id!);
  await confirmInvoice(deps(gw), st.invoice_id!, "poll");
  const { rows } = await db().execute(sql`select id, qty from order_items where order_id = ${orderId}`);
  const item = rows[0] as { id: number; qty: number };
  return { gw, user, variantId, orderId, orderItemId: Number(item.id) };
}
