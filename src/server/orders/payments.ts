import "server-only";
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { cartHashSource, amountAllowed, orderTotals, type CheckoutData } from "@/lib/checkout/order";
import { CHECKOUT, STORE_NAME } from "@/lib/config";
import { formatOrderNumber } from "@/lib/format";
import { alertAdmin } from "@/server/email/orders";
import { isRetryable, needsAdminAlert, VerifyError, type Invoice, type QpayGateway } from "@/lib/verifymn/types";

/**
 * Order + payment state machine (Verify.MN QPay). Payment success is decided ONLY from a
 * server-side GET /qpay/invoices/{id} (never from the browser or the callback's query string).
 *
 * Every function takes its gateway explicitly so tests can inject failures.
 */

export type PaymentDeps = {
  gw: QpayGateway;
  appUrl: string;
  /** Backoff between create attempts (same Idempotency-Key + body each time). */
  retryDelaysMs?: number[];
  sleep?: (ms: number) => Promise<void>;
};

type EventSource = "create" | "callback" | "poll" | "cron" | "admin";

const defaultSleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class CheckoutError extends Error {
  constructor(
    readonly code: "empty" | "cart_changed" | "out_of_stock" | "amount",
    message: string,
    readonly detail?: { name?: string; available?: number },
  ) {
    super(message);
    this.name = "CheckoutError";
  }
}

/* ───────────── helpers ───────────── */

async function logPaymentEvent(
  conn: Tx | ReturnType<typeof db>,
  e: { paymentId: number | null; invoiceId: string | null; source: EventSource; type: string; details?: Record<string, unknown>; error?: string | null },
) {
  await conn.execute(sql`
    insert into payment_events (payment_id, invoice_id, source, type, details, error)
    values (${e.paymentId}, ${e.invoiceId}, ${e.source}, ${e.type}, ${e.details ? JSON.stringify(e.details) : null}::jsonb, ${e.error ?? null})`);
}

async function orderEvent(tx: Tx, orderId: number, type: string, status: string | null, note: string, actor = "system") {
  await tx.execute(sql`
    insert into order_events (order_id, type, status, note, actor)
    values (${orderId}, ${type}, ${status}::order_status, ${note}, ${actor})`);
}

/** pending → cancelled and give the reserved stock back. Returns false if not pending. */
export async function cancelOrderTx(tx: Tx, orderId: number, note: string, actor = "system"): Promise<boolean> {
  const { rows } = await tx.execute(sql`
    update orders set status = 'cancelled', updated_at = now()
    where id = ${orderId} and status = 'pending' returning id`);
  if (rows.length === 0) return false;
  await tx.execute(sql`
    update product_variants v set stock = v.stock + (oi.qty - oi.restocked_qty)
    from order_items oi
    where oi.order_id = ${orderId} and oi.variant_id = v.id and oi.qty > oi.restocked_qty`);
  await tx.execute(sql`update order_items set restocked_qty = qty where order_id = ${orderId}`);
  await orderEvent(tx, orderId, "status_change", "cancelled", note, actor);
  return true;
}

/** Remove what was bought from the buyer's cart (anything added since stays). */
async function clearPurchasedFromCart(tx: Tx, orderId: number) {
  await tx.execute(sql`
    with bought as (
      select oi.variant_id, sum(oi.qty)::int as qty, o.user_id
      from order_items oi join orders o on o.id = oi.order_id
      where oi.order_id = ${orderId} and oi.variant_id is not null and o.user_id is not null
      group by oi.variant_id, o.user_id
    ), deleted as (
      delete from cart_items ci using bought b, carts c
      where c.user_id = b.user_id and ci.cart_id = c.id and ci.variant_id = b.variant_id and ci.qty <= b.qty
      returning ci.variant_id
    )
    update cart_items ci set qty = ci.qty - b.qty
    from bought b, carts c
    where c.user_id = b.user_id and ci.cart_id = c.id and ci.variant_id = b.variant_id and ci.qty > b.qty`);
}

export function invoiceBody(orderId: number, amount: number, appUrl: string) {
  return {
    amount,
    description: `${STORE_NAME} ${formatOrderNumber(orderId)}`,
    callbackUrl: `${appUrl}/api/verify/qpay/callback?order=${orderId}`,
  };
}

/* ───────────── create order ───────────── */

type LockedVariant = {
  id: number;
  product_id: number;
  sku: string;
  color: string | null;
  size: string | null;
  price_mnt: number;
  stock: number;
  name: string;
  slug: string;
  status: string;
  image: string | null;
};

export type CreateOrderResult = { orderId: number; reused: boolean; payment: EnsureInvoiceResult | null };

export async function createOrder(
  deps: PaymentDeps,
  user: { id: string; email: string },
  data: CheckoutData,
): Promise<CreateOrderResult> {
  const { rows: cartRows } = await db().execute(sql`
    select ci.variant_id, ci.qty from cart_items ci join carts c on c.id = ci.cart_id
    where c.user_id = ${user.id} order by ci.variant_id`);
  const lines = (cartRows as { variant_id: number; qty: number }[]).map((r) => ({ variantId: Number(r.variant_id), qty: Number(r.qty) }));
  if (lines.length === 0) throw new CheckoutError("empty", "cart is empty");

  const created = await db().transaction(async (tx) => {
    // One checkout at a time per user (double-click, two tabs).
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${user.id}, 0))`);

    // Lock variants in id order (deadlock-free) and price from the DB, never from the client.
    const ids = sql.join(lines.map((l) => sql`${l.variantId}`), sql`, `);
    const { rows } = await tx.execute(sql`
      select v.id, v.product_id, v.sku, v.color, v.size, v.price_mnt, v.stock, p.name, p.slug, p.status,
        (select url from product_media m where m.product_id = p.id and m.type = 'image' order by m.position limit 1) as image
      from product_variants v join products p on p.id = v.product_id
      where v.id in (${ids}) order by v.id for update of v`);
    const byId = new Map((rows as LockedVariant[]).map((r) => [Number(r.id), r]));

    let subtotal = 0;
    const priced = lines.map((l) => {
      const v = byId.get(l.variantId);
      if (!v || v.status !== "active") throw new CheckoutError("cart_changed", "item no longer sold");
      if (l.qty > CHECKOUT.maxQtyPerLine) throw new CheckoutError("cart_changed", "qty too high");
      subtotal += Number(v.price_mnt) * l.qty;
      return { ...l, v, priceMnt: Number(v.price_mnt) };
    });
    const totals = orderTotals(subtotal, data.shippingMethod);
    if (!amountAllowed(totals.total)) throw new CheckoutError("amount", "amount out of range");
    const cartHash = createHash("sha256").update(cartHashSource(priced, data)).digest("hex");

    // Same submission again (double click / back button): reuse the live order.
    const { rows: same } = await tx.execute(sql`
      select id from orders where user_id = ${user.id} and status = 'pending'
      and cart_hash = ${cartHash} and hold_expires_at > now() limit 1`);
    if (same.length > 0) return { orderId: Number((same[0] as { id: number }).id), reused: true, paymentId: null };

    // Any other pending order of this user is superseded: release its stock.
    const { rows: others } = await tx.execute(sql`
      select id from orders where user_id = ${user.id} and status = 'pending' order by id for update`);
    for (const o of others as { id: number }[]) await cancelOrderTx(tx, Number(o.id), "Шинэ захиалгаар солигдсон");

    // Reserve stock; the WHERE makes overselling impossible even without the row lock.
    for (const l of priced) {
      const { rows: ok } = await tx.execute(sql`
        update product_variants set stock = stock - ${l.qty}
        where id = ${l.variantId} and stock >= ${l.qty} returning id`);
      if (ok.length === 0) {
        throw new CheckoutError("out_of_stock", "not enough stock", { name: l.v.name, available: Number(l.v.stock) });
      }
    }

    const address = {
      fullName: data.fullName,
      phone: data.phone,
      province: data.province,
      district: data.district,
      khoroo: data.khoroo,
      line: data.line,
    };
    const { rows: orderRows } = await tx.execute(sql`
      insert into orders (user_id, email, phone, status, subtotal_mnt, shipping_mnt, tax_mnt, total_mnt,
        shipping_method, shipping_address, cart_hash, hold_expires_at,
        ebarimt_recipient, ebarimt_consumer_no, ebarimt_customer_reg_no)
      values (${user.id}, ${user.email}, ${data.phone}, 'pending', ${totals.subtotal}, ${totals.shipping}, ${totals.vat}, ${totals.total},
        ${data.shippingMethod}::shipping_method, ${JSON.stringify(address)}::jsonb, ${cartHash},
        now() + make_interval(mins => ${CHECKOUT.holdMinutes}),
        ${data.ebarimtRecipient}::ebarimt_recipient, ${data.ebarimtConsumerNo}, ${data.ebarimtCustomerRegNo})
      returning id`);
    const orderId = Number((orderRows[0] as { id: number }).id);

    for (const l of priced) {
      await tx.execute(sql`
        insert into order_items (order_id, product_id, variant_id, product_name, product_slug, sku, options, image_url, unit_price_mnt, qty)
        values (${orderId}, ${l.v.product_id}, ${l.variantId}, ${l.v.name}, ${l.v.slug}, ${l.v.sku},
          ${JSON.stringify({ color: l.v.color, size: l.v.size })}::jsonb, ${l.v.image}, ${l.priceMnt}, ${l.qty})`);
    }
    await orderEvent(tx, orderId, "status_change", "pending", "Захиалга үүсгэсэн", "customer");
    const { rows: payRows } = await tx.execute(sql`
      insert into payments (order_id, idempotency_key, amount_mnt, status)
      values (${orderId}, ${`order-${orderId}-1`}, ${totals.total}, 'creating') returning id`);
    return { orderId, reused: false, paymentId: Number((payRows[0] as { id: number }).id) };
  });

  // Network call outside the transaction: never hold row locks while waiting on Verify.MN.
  const payment = created.paymentId ? await ensureInvoice(deps, created.paymentId) : null;
  return { orderId: created.orderId, reused: created.reused, payment };
}

/* ───────────── invoice creation ───────────── */

export type EnsureInvoiceResult =
  | { status: "open" }
  | { status: "creating"; code: string }
  | { status: "create_failed"; code: string }
  | { status: "skipped" };

type PaymentRow = {
  id: number;
  order_id: number;
  invoice_id: string | null;
  idempotency_key: string;
  amount_mnt: number;
  status: string;
  created_at: Date | string;
};

async function markCreateFailed(paymentId: number, orderId: number, code: string) {
  await db().transaction(async (tx) => {
    const { rows } = await tx.execute(sql`
      update payments set status = 'create_failed', error = ${code}, updated_at = now()
      where id = ${paymentId} and status = 'creating' returning id`);
    if (rows.length === 0) return;
    await cancelOrderTx(tx, orderId, `Нэхэмжлэх үүсгэж чадсангүй (${code})`);
  });
  if (needsAdminAlert(code)) {
    await alertAdmin(code, "Verify.MN дээр нэхэмжлэх үүсгэж чадсангүй — дансны үлдэгдэл, тохиргоог шалгана уу.", orderId);
  }
}

/**
 * Create (or recover) the Verify.MN invoice for a `creating` payment. Same Idempotency-Key and
 * byte-identical body on every attempt, so retries can never produce a second invoice.
 */
export async function ensureInvoice(
  deps: PaymentDeps,
  paymentId: number,
  opts: { attempts?: number; failAfterMs?: number } = {},
): Promise<EnsureInvoiceResult> {
  const { rows } = await db().execute(sql`select * from payments where id = ${paymentId}`);
  const p = rows[0] as PaymentRow | undefined;
  if (!p || p.status !== "creating") return { status: "skipped" };

  const orderId = Number(p.order_id);
  const body = invoiceBody(orderId, Number(p.amount_mnt), deps.appUrl);
  const delays = deps.retryDelaysMs ?? [500, 1000, 2000];
  const attempts = opts.attempts ?? delays.length;
  const sleep = deps.sleep ?? defaultSleep;
  let lastCode = "UNKNOWN";

  for (let i = 0; i < attempts; i++) {
    if (i > 0) await sleep(delays[i - 1] ?? 2000);
    try {
      const inv = await deps.gw.createInvoice(body, { idempotencyKey: p.idempotency_key, timeoutMs: 8_000 });
      if (inv.amount !== Number(p.amount_mnt)) throw new VerifyError("AMOUNT_MISMATCH", 0, "invoice amount differs");
      await db().transaction(async (tx) => {
        await tx.execute(sql`
          update payments set status = 'open', invoice_id = ${inv.invoiceId}, qr_text = ${inv.qrText ?? null},
            qr_image = ${inv.qrImage ?? null}, urls = ${JSON.stringify(inv.urls ?? [])}::jsonb,
            expires_at = ${inv.expiresAt}, error = null, updated_at = now()
          where id = ${paymentId} and status = 'creating'`);
        await logPaymentEvent(tx, { paymentId, invoiceId: inv.invoiceId, source: "create", type: "invoice_created", details: { attempt: i + 1 } });
      });
      return { status: "open" };
    } catch (e) {
      lastCode = e instanceof VerifyError ? e.code : "UNKNOWN";
      await logPaymentEvent(db(), {
        paymentId,
        invoiceId: null,
        source: "create",
        type: "invoice_create_error",
        details: { attempt: i + 1, status: e instanceof VerifyError ? e.status : null },
        error: lastCode,
      });
      if (!isRetryable(e)) {
        await markCreateFailed(paymentId, orderId, lastCode);
        return { status: "create_failed", code: lastCode };
      }
    }
  }

  // Still ambiguous (timeouts / 5xx): keep `creating` so cron retries with the same key, unless too old.
  const ageMs = Date.now() - new Date(p.created_at).getTime();
  if (opts.failAfterMs !== undefined && ageMs > opts.failAfterMs) {
    await markCreateFailed(paymentId, orderId, lastCode);
    return { status: "create_failed", code: lastCode };
  }
  await db().execute(sql`update payments set error = ${lastCode}, updated_at = now() where id = ${paymentId}`);
  return { status: "creating", code: lastCode };
}

/* ───────────── confirmation ───────────── */

export type MarkPaidResult = "paid" | "paid_late" | "noop" | "amount_mismatch" | "needs_refund";

/**
 * Apply a verified PAID invoice. Idempotent: concurrent callbacks/polls serialize on the
 * payment row lock and all but the first become no-ops.
 */
export async function markPaid(paymentId: number, inv: Invoice, source: EventSource): Promise<MarkPaidResult> {
  return db().transaction(async (tx) => {
    const { rows: pr } = await tx.execute(sql`select * from payments where id = ${paymentId} for update`);
    const p = pr[0] as PaymentRow | undefined;
    if (!p || p.invoice_id !== inv.invoiceId) return "noop";
    if (["paid", "paid_needs_refund", "amount_mismatch"].includes(p.status)) return "noop";

    const orderId = Number(p.order_id);
    const { rows: or } = await tx.execute(sql`select id, status, total_mnt, refunded_mnt from orders where id = ${orderId} for update`);
    const order = or[0] as { id: number; status: string; total_mnt: number; refunded_mnt: number };
    const paidAt = inv.paidAt ?? new Date().toISOString();

    if (inv.status !== "PAID") return "noop";
    if (inv.amount !== Number(p.amount_mnt) || Number(p.amount_mnt) !== Number(order.total_mnt)) {
      await tx.execute(sql`
        update payments set status = 'amount_mismatch', error = 'AMOUNT_MISMATCH', last_checked_at = now(), updated_at = now()
        where id = ${paymentId}`);
      await logPaymentEvent(tx, {
        paymentId,
        invoiceId: inv.invoiceId,
        source,
        type: "amount_mismatch",
        details: { expected: Number(order.total_mnt), invoiceAmount: inv.amount },
        error: "AMOUNT_MISMATCH",
      });
      await orderEvent(tx, orderId, "payment", null, "Төлбөрийн дүн зөрсөн — шалгах шаардлагатай");
      return "amount_mismatch";
    }

    const settle = async (type: string, note: string) => {
      await tx.execute(sql`update orders set status = 'paid', paid_at = ${paidAt}, updated_at = now() where id = ${orderId}`);
      await tx.execute(sql`
        update payments set status = 'paid', paid_at = ${paidAt}, last_checked_at = now(), error = null, updated_at = now()
        where id = ${paymentId}`);
      await orderEvent(tx, orderId, "status_change", "paid", note);
      await logPaymentEvent(tx, { paymentId, invoiceId: inv.invoiceId, source, type, details: { amount: inv.amount } });
      await clearPurchasedFromCart(tx, orderId);
    };

    const needsRefund = async (reason: string) => {
      await tx.execute(sql`
        update payments set status = 'paid_needs_refund', paid_at = ${paidAt}, last_checked_at = now(), error = ${reason}, updated_at = now()
        where id = ${paymentId}`);
      await logPaymentEvent(tx, { paymentId, invoiceId: inv.invoiceId, source, type: "paid_needs_refund", error: reason });
      await orderEvent(tx, orderId, "payment", null, "Төлбөр орсон ч захиалга биелэх боломжгүй — буцаалт хийх");
      return "needs_refund" as const;
    };

    if (order.status === "pending") {
      await settle("paid", "Төлбөр баталгаажсан (QPay)");
      return "paid";
    }

    if (order.status === "cancelled" && Number(order.refunded_mnt) === 0) {
      // Late payment after the hold expired: take the stock back atomically, or refund.
      const { rows: orphan } = await tx.execute(sql`
        select 1 from order_items where order_id = ${orderId} and variant_id is null limit 1`);
      if (orphan.length > 0) return needsRefund("LATE_PAYMENT_NO_STOCK");
      const { rows: items } = await tx.execute(sql`
        select oi.id, oi.variant_id, oi.restocked_qty, v.stock
        from order_items oi join product_variants v on v.id = oi.variant_id
        where oi.order_id = ${orderId} order by oi.variant_id for update of v`);
      const list = items as { id: number; variant_id: number; restocked_qty: number; stock: number }[];
      const possible = list.every((i) => Number(i.stock) >= Number(i.restocked_qty));
      if (!possible) return needsRefund("LATE_PAYMENT_NO_STOCK");
      for (const i of list) {
        if (Number(i.restocked_qty) === 0) continue;
        await tx.execute(sql`update product_variants set stock = stock - ${i.restocked_qty} where id = ${i.variant_id}`);
        await tx.execute(sql`update order_items set restocked_qty = 0 where id = ${i.id}`);
      }
      await settle("paid_late", "Хугацаа дууссаны дараа төлөгдсөн — нөөц дахин баталгаажсан");
      return "paid_late";
    }

    // Already paid by another invoice, refunded, or fulfilled: money must go back.
    return needsRefund("ORDER_NOT_PAYABLE");
  });
}

export type ConfirmResult = { invoiceStatus: Invoice["status"] | null; result: MarkPaidResult | "expired" | "open" | "skipped" };

/** Ask Verify.MN for the truth about one invoice and apply it. */
export async function confirmInvoice(
  deps: PaymentDeps,
  invoiceId: string,
  source: EventSource,
  timeoutMs = 5_000,
): Promise<ConfirmResult> {
  const { rows } = await db().execute(sql`select * from payments where invoice_id = ${invoiceId}`);
  const p = rows[0] as PaymentRow | undefined;
  if (!p) return { invoiceStatus: null, result: "skipped" };
  if (p.status !== "open") return { invoiceStatus: null, result: "skipped" };

  const inv = await deps.gw.getInvoice(invoiceId, { timeoutMs });
  if (inv.invoiceId !== invoiceId) return { invoiceStatus: null, result: "skipped" };

  if (inv.status === "PAID") {
    const result = await markPaid(Number(p.id), inv, source);
    if (result === "amount_mismatch") {
      await alertAdmin("AMOUNT_MISMATCH", "Төлсөн дүн захиалгын дүнтэй таарахгүй байна. Захиалга төлөгдсөнд тооцогдоогүй.", Number(p.order_id));
    } else if (result === "needs_refund") {
      await alertAdmin("PAID_NEEDS_REFUND", "Төлбөр орсон ч захиалгыг биелүүлэх боломжгүй — буцаалт хийх шаардлагатай.", Number(p.order_id));
    }
    return { invoiceStatus: "PAID", result };
  }

  if (inv.status === "EXPIRED") {
    await db().transaction(async (tx) => {
      const { rows: upd } = await tx.execute(sql`
        update payments set status = 'expired', last_checked_at = now(), updated_at = now()
        where id = ${p.id} and status = 'open' returning id`);
      if (upd.length === 0) return;
      await logPaymentEvent(tx, { paymentId: Number(p.id), invoiceId, source, type: "expired" });
      await cancelOrderTx(tx, Number(p.order_id), "Нэхэмжлэхийн хугацаа дууссан");
    });
    return { invoiceStatus: "EXPIRED", result: "expired" };
  }

  await db().execute(sql`update payments set last_checked_at = now() where id = ${p.id}`);
  return { invoiceStatus: "OPEN", result: "open" };
}

/* ───────────── customer cancel ───────────── */

export async function cancelOrderByCustomer(userId: string, orderId: number): Promise<boolean> {
  return db().transaction(async (tx) => {
    const { rows } = await tx.execute(sql`
      select id from orders where id = ${orderId} and user_id = ${userId} and status = 'pending' for update`);
    if (rows.length === 0) return false;
    return cancelOrderTx(tx, orderId, "Хэрэглэгч цуцалсан", "customer");
  });
}

/* ───────────── cron ───────────── */

export type ReconcileSummary = {
  checked: number;
  paid: number;
  expired: number;
  holdsReleased: number;
  creatingRetried: number;
  createFailed: number;
  errors: number;
};

/** Safety net for missed callbacks, abandoned checkouts and stuck invoice creation. */
export async function reconcile(
  deps: PaymentDeps,
  opts: { limit?: number; deadlineMs?: number } = {},
): Promise<ReconcileSummary> {
  const limit = opts.limit ?? 50;
  const deadline = Date.now() + (opts.deadlineMs ?? 50_000);
  const s: ReconcileSummary = { checked: 0, paid: 0, expired: 0, holdsReleased: 0, creatingRetried: 0, createFailed: 0, errors: 0 };

  // 1. Open invoices not checked in the last minute (missed callbacks, expiry).
  const { rows: open } = await db().execute(sql`
    select invoice_id from payments
    where status = 'open' and invoice_id is not null
      and (last_checked_at is null or last_checked_at < now() - interval '60 seconds')
    order by last_checked_at nulls first limit ${limit}`);
  for (const r of open as { invoice_id: string }[]) {
    if (Date.now() > deadline) break;
    try {
      const res = await confirmInvoice(deps, r.invoice_id, "cron");
      s.checked++;
      if (res.result === "paid" || res.result === "paid_late") s.paid++;
      if (res.result === "expired") s.expired++;
    } catch (e) {
      s.errors++;
      await logPaymentEvent(db(), {
        paymentId: null,
        invoiceId: r.invoice_id,
        source: "cron",
        type: "check_error",
        error: e instanceof VerifyError ? e.code : "UNKNOWN",
      });
    }
  }

  // 2. Holds past their time: release stock (the invoice stays watched until it expires).
  const { rows: stale } = await db().execute(sql`
    select id from orders where status = 'pending' and hold_expires_at < now() order by id limit ${limit}`);
  for (const r of stale as { id: number }[]) {
    if (Date.now() > deadline) break;
    const released = await db().transaction((tx) => cancelOrderTx(tx, Number(r.id), "Төлбөрийн хугацаа (30 мин) дууссан"));
    if (released) s.holdsReleased++;
  }

  // 3. Invoice creation stuck > 2 min: retry with the same key; give up after 15 min.
  const { rows: creating } = await db().execute(sql`
    select p.id, o.status as order_status from payments p join orders o on o.id = p.order_id
    where p.status = 'creating' and p.created_at < now() - interval '2 minutes' order by p.id limit ${limit}`);
  for (const r of creating as { id: number; order_status: string }[]) {
    if (Date.now() > deadline) break;
    if (r.order_status !== "pending") {
      await db().execute(sql`
        update payments set status = 'create_failed', error = 'ORDER_NOT_PENDING', updated_at = now()
        where id = ${r.id} and status = 'creating'`);
      s.createFailed++;
      continue;
    }
    const res = await ensureInvoice(deps, Number(r.id), { attempts: 1, failAfterMs: 15 * 60_000 });
    s.creatingRetried++;
    if (res.status === "create_failed") s.createFailed++;
  }

  return s;
}
