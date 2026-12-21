import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import type { ProductColor, ProductSpec, QpayUrl, ShippingAddress } from "@/db/schema";
import type { OrderStatus } from "@/lib/orders/state";

/**
 * Admin read models. Callers must have passed requireAdmin(). Money sums are computed as
 * bigint in SQL and returned as text, then converted (well inside Number's safe range here).
 */

const n = (v: unknown) => Number(v ?? 0);
const iso = (d: unknown) => (d ? new Date(d as string).toISOString() : null);

/** Orders that count as revenue (money received and kept, net of refunds). */
const REVENUE_STATUSES = sql`('paid','processing','shipped','delivered','partially_refunded','refunded')`;

/* ───────────── dashboard ───────────── */

export type Kpi = { current: number; previous: number };
export type Dashboard = {
  kpis: { revenue: Kpi; orders: Kpi; aov: Kpi; refunds: Kpi };
  daily: { day: string; revenue: number; orders: number }[];
  topProducts: { name: string; slug: string; qty: number; revenue: number }[];
  recentOrders: { id: number; email: string; status: OrderStatus; totalMnt: number; createdAt: string }[];
  lowStock: { variantId: number; productId: number; name: string; sku: string; color: string | null; size: string | null; stock: number; threshold: number }[];
  alerts: {
    paymentErrors: { id: number; invoiceId: string | null; source: string; type: string; error: string; at: string }[];
    needsRefund: { id: number; paymentStatus: string; totalMnt: number; refundedMnt: number }[];
    ebarimtFailed: { orderId: number; error: string | null }[];
  };
};

export async function getDashboard(): Promise<Dashboard> {
  const [kpi, daily, top, recent, low, perr, refund, eb] = await Promise.all([
    db().execute(sql`
      with w as (
        select case when paid_at >= now() - interval '30 days' then 'cur' else 'prev' end as win,
               (total_mnt - refunded_mnt)::bigint as net, refunded_mnt::bigint as refunded
        from orders
        where status in ${REVENUE_STATUSES} and paid_at >= now() - interval '60 days'
      )
      select win, coalesce(sum(net), 0)::text as revenue, count(*)::int as orders, coalesce(sum(refunded), 0)::text as refunds
      from w group by win`),
    db().execute(sql`
      with days as (
        select generate_series(
          (now() at time zone 'Asia/Ulaanbaatar')::date - 89,
          (now() at time zone 'Asia/Ulaanbaatar')::date, interval '1 day')::date as day
      )
      select to_char(d.day, 'YYYY-MM-DD') as day,
             coalesce(sum(o.total_mnt - o.refunded_mnt), 0)::text as revenue,
             count(o.id)::int as orders
      from days d
      left join orders o on (o.paid_at at time zone 'Asia/Ulaanbaatar')::date = d.day and o.status in ${REVENUE_STATUSES}
      group by d.day order by d.day`),
    db().execute(sql`
      select oi.product_name as name, oi.product_slug as slug, sum(oi.qty)::int as qty,
             sum(oi.qty * oi.unit_price_mnt)::text as revenue
      from order_items oi join orders o on o.id = oi.order_id
      where o.status in ${REVENUE_STATUSES} and o.paid_at >= now() - interval '30 days'
      group by oi.product_name, oi.product_slug order by sum(oi.qty * oi.unit_price_mnt) desc limit 5`),
    db().execute(sql`select id, email, status, total_mnt, created_at from orders order by id desc limit 6`),
    db().execute(sql`
      select v.id as variant_id, p.id as product_id, p.name, v.sku, v.color, v.size, v.stock, v.low_stock_threshold
      from product_variants v join products p on p.id = v.product_id
      where p.status = 'active' and v.stock <= v.low_stock_threshold
      order by v.stock, p.name limit 8`),
    db().execute(sql`
      select id, invoice_id, source, type, error, processed_at from payment_events
      where error is not null and processed_at >= now() - interval '7 days'
      order by processed_at desc limit 8`),
    db().execute(sql`
      select o.id, p.status as payment_status, o.total_mnt, o.refunded_mnt
      from orders o join lateral (select status from payments where order_id = o.id order by id desc limit 1) p on true
      where p.status in ('paid_needs_refund', 'amount_mismatch') and o.refunded_mnt < o.total_mnt
      order by o.id desc limit 10`),
    db().execute(sql`select order_id, error from ebarimt_receipts where is_current and status = 'failed' order by order_id desc limit 10`),
  ]);

  const k = Object.fromEntries((kpi.rows as Record<string, unknown>[]).map((r) => [r.win, r]));
  const pick = (w: string, f: string) => n((k[w] as Record<string, unknown> | undefined)?.[f]);
  const aov = (w: string) => (pick(w, "orders") ? Math.round(pick(w, "revenue") / pick(w, "orders")) : 0);

  return {
    kpis: {
      revenue: { current: pick("cur", "revenue"), previous: pick("prev", "revenue") },
      orders: { current: pick("cur", "orders"), previous: pick("prev", "orders") },
      aov: { current: aov("cur"), previous: aov("prev") },
      refunds: { current: pick("cur", "refunds"), previous: pick("prev", "refunds") },
    },
    daily: (daily.rows as Record<string, unknown>[]).map((r) => ({ day: String(r.day), revenue: n(r.revenue), orders: n(r.orders) })),
    topProducts: (top.rows as Record<string, unknown>[]).map((r) => ({ name: String(r.name), slug: String(r.slug), qty: n(r.qty), revenue: n(r.revenue) })),
    recentOrders: (recent.rows as Record<string, unknown>[]).map((r) => ({
      id: n(r.id),
      email: String(r.email),
      status: r.status as OrderStatus,
      totalMnt: n(r.total_mnt),
      createdAt: iso(r.created_at)!,
    })),
    lowStock: (low.rows as Record<string, unknown>[]).map((r) => ({
      variantId: n(r.variant_id),
      productId: n(r.product_id),
      name: String(r.name),
      sku: String(r.sku),
      color: (r.color as string | null) ?? null,
      size: (r.size as string | null) ?? null,
      stock: n(r.stock),
      threshold: n(r.low_stock_threshold),
    })),
    alerts: {
      paymentErrors: (perr.rows as Record<string, unknown>[]).map((r) => ({
        id: n(r.id),
        invoiceId: (r.invoice_id as string | null) ?? null,
        source: String(r.source),
        type: String(r.type),
        error: String(r.error),
        at: iso(r.processed_at)!,
      })),
      needsRefund: (refund.rows as Record<string, unknown>[]).map((r) => ({
        id: n(r.id),
        paymentStatus: String(r.payment_status),
        totalMnt: n(r.total_mnt),
        refundedMnt: n(r.refunded_mnt),
      })),
      ebarimtFailed: (eb.rows as Record<string, unknown>[]).map((r) => ({ orderId: n(r.order_id), error: (r.error as string | null) ?? null })),
    },
  };
}

/* ───────────── orders ───────────── */

export const ORDER_TABS = ["all", "pending", "paid", "processing", "shipped", "delivered", "refunds", "cancelled", "attention"] as const;
export type OrderTab = (typeof ORDER_TABS)[number];

export type OrderRow = {
  id: number;
  email: string;
  name: string;
  phone: string;
  status: OrderStatus;
  paymentStatus: string | null;
  totalMnt: number;
  refundedMnt: number;
  createdAt: string;
};

const ADMIN_PAGE = 25;

function tabFilter(tab: OrderTab): SQL {
  switch (tab) {
    case "all":
      return sql`true`;
    case "refunds":
      return sql`o.refunded_mnt > 0`;
    case "attention":
      return sql`(p.status in ('paid_needs_refund', 'amount_mismatch') and o.refunded_mnt < o.total_mnt)`;
    default:
      return sql`o.status = ${tab}::order_status`;
  }
}

export async function listOrders(tab: OrderTab, q: string, page: number): Promise<{ rows: OrderRow[]; total: number; pageSize: number }> {
  const term = q.trim();
  const ordMatch = /^ord-?(\d{1,10})$/i.exec(term);
  const idMatch = /^(\d{1,10})$/.exec(term);
  const search = !term
    ? sql`true`
    : ordMatch
      ? sql`o.id = ${Number(ordMatch[1])}` // explicit order number: exact
      : idMatch
        ? sql`(o.id = ${Number(idMatch[1])} or o.phone like ${"%" + idMatch[1] + "%"})`
      : sql`(o.email ilike ${"%" + term + "%"} or o.shipping_address->>'fullName' ilike ${"%" + term + "%"})`;
  const where = sql`${tabFilter(tab)} and ${search}`;
  const base = sql`from orders o left join lateral (select status from payments where order_id = o.id order by id desc limit 1) p on true where ${where}`;

  const [{ rows }, { rows: cnt }] = await Promise.all([
    db().execute(sql`
      select o.id, o.email, o.phone, o.shipping_address->>'fullName' as name, o.status, p.status as payment_status,
             o.total_mnt, o.refunded_mnt, o.created_at
      ${base} order by o.id desc limit ${ADMIN_PAGE} offset ${(Math.max(1, page) - 1) * ADMIN_PAGE}`),
    db().execute(sql`select count(*)::int as c ${base}`),
  ]);
  return {
    rows: (rows as Record<string, unknown>[]).map((r) => ({
      id: n(r.id),
      email: String(r.email),
      name: String(r.name ?? ""),
      phone: String(r.phone),
      status: r.status as OrderStatus,
      paymentStatus: (r.payment_status as string | null) ?? null,
      totalMnt: n(r.total_mnt),
      refundedMnt: n(r.refunded_mnt),
      createdAt: iso(r.created_at)!,
    })),
    total: n((cnt[0] as { c: number }).c),
    pageSize: ADMIN_PAGE,
  };
}

export type AdminOrder = {
  id: number;
  email: string;
  phone: string;
  userId: string | null;
  status: OrderStatus;
  subtotalMnt: number;
  shippingMnt: number;
  taxMnt: number;
  totalMnt: number;
  refundedMnt: number;
  shippingMethod: string;
  address: ShippingAddress;
  carrier: string | null;
  trackingNumber: string | null;
  ebarimtRecipient: string;
  ebarimtConsumerNo: string | null;
  ebarimtCustomerRegNo: string | null;
  paidAt: string | null;
  createdAt: string;
  items: { id: number; name: string; slug: string; sku: string; options: { color?: string | null; size?: string | null }; qty: number; restockedQty: number; unitPriceMnt: number }[];
  payments: { id: number; status: string; invoiceId: string | null; amountMnt: number; paidAt: string | null; error: string | null; createdAt: string; urls: QpayUrl[] | null }[];
  refunds: { id: number; amountMnt: number; reason: string; bankReference: string; restocked: { orderItemId: number; qty: number }[]; createdAt: string }[];
  receipts: { id: number; status: string; amountMnt: number; vatMnt: number | null; ddtd: string | null; isCurrent: boolean; attempts: number; error: string | null; issuedAt: string | null; createdAt: string }[];
  events: { id: number; type: string; status: string | null; note: string | null; actor: string; createdAt: string }[];
  paymentEvents: { id: number; source: string; type: string; error: string | null; at: string }[];
};

export async function getAdminOrder(orderId: number): Promise<AdminOrder | null> {
  const { rows } = await db().execute(sql`select * from orders where id = ${orderId}`);
  const o = rows[0] as Record<string, unknown> | undefined;
  if (!o) return null;
  const [items, pays, refunds, receipts, events, pevents] = await Promise.all([
    db().execute(sql`select * from order_items where order_id = ${orderId} order by id`),
    db().execute(sql`select * from payments where order_id = ${orderId} order by id desc`),
    db().execute(sql`select * from refunds where order_id = ${orderId} order by id`),
    db().execute(sql`select * from ebarimt_receipts where order_id = ${orderId} order by id`),
    db().execute(sql`select * from order_events where order_id = ${orderId} order by created_at, id`),
    db().execute(sql`
      select e.id, e.source, e.type, e.error, e.processed_at from payment_events e
      join payments p on p.id = e.payment_id where p.order_id = ${orderId} order by e.processed_at, e.id`),
  ]);
  const R = (x: { rows: unknown[] }) => x.rows as Record<string, unknown>[];
  return {
    id: n(o.id),
    email: String(o.email),
    phone: String(o.phone),
    userId: (o.user_id as string | null) ?? null,
    status: o.status as OrderStatus,
    subtotalMnt: n(o.subtotal_mnt),
    shippingMnt: n(o.shipping_mnt),
    taxMnt: n(o.tax_mnt),
    totalMnt: n(o.total_mnt),
    refundedMnt: n(o.refunded_mnt),
    shippingMethod: String(o.shipping_method),
    address: o.shipping_address as ShippingAddress,
    carrier: (o.carrier as string | null) ?? null,
    trackingNumber: (o.tracking_number as string | null) ?? null,
    ebarimtRecipient: String(o.ebarimt_recipient),
    ebarimtConsumerNo: (o.ebarimt_consumer_no as string | null) ?? null,
    ebarimtCustomerRegNo: (o.ebarimt_customer_reg_no as string | null) ?? null,
    paidAt: iso(o.paid_at),
    createdAt: iso(o.created_at)!,
    items: R(items).map((i) => ({
      id: n(i.id),
      name: String(i.product_name),
      slug: String(i.product_slug),
      sku: String(i.sku),
      options: (i.options as { color?: string | null; size?: string | null }) ?? {},
      qty: n(i.qty),
      restockedQty: n(i.restocked_qty),
      unitPriceMnt: n(i.unit_price_mnt),
    })),
    payments: R(pays).map((p) => ({
      id: n(p.id),
      status: String(p.status),
      invoiceId: (p.invoice_id as string | null) ?? null,
      amountMnt: n(p.amount_mnt),
      paidAt: iso(p.paid_at),
      error: (p.error as string | null) ?? null,
      createdAt: iso(p.created_at)!,
      urls: null,
    })),
    refunds: R(refunds).map((r) => ({
      id: n(r.id),
      amountMnt: n(r.amount_mnt),
      reason: String(r.reason),
      bankReference: String(r.bank_reference),
      restocked: (r.restocked as { orderItemId: number; qty: number }[]) ?? [],
      createdAt: iso(r.created_at)!,
    })),
    receipts: R(receipts).map((r) => ({
      id: n(r.id),
      status: String(r.status),
      amountMnt: n(r.amount_mnt),
      vatMnt: r.vat_mnt === null ? null : n(r.vat_mnt),
      ddtd: (r.ddtd as string | null) ?? null,
      isCurrent: Boolean(r.is_current),
      attempts: n(r.attempts),
      error: (r.error as string | null) ?? null,
      issuedAt: iso(r.issued_at),
      createdAt: iso(r.created_at)!,
    })),
    events: R(events).map((e) => ({
      id: n(e.id),
      type: String(e.type),
      status: (e.status as string | null) ?? null,
      note: (e.note as string | null) ?? null,
      actor: String(e.actor),
      createdAt: iso(e.created_at)!,
    })),
    paymentEvents: R(pevents).map((e) => ({
      id: n(e.id),
      source: String(e.source),
      type: String(e.type),
      error: (e.error as string | null) ?? null,
      at: iso(e.processed_at)!,
    })),
  };
}

/* ───────────── products & inventory ───────────── */

export type AdminProductRow = {
  id: number;
  slug: string;
  name: string;
  status: string;
  category: string;
  variants: number;
  stock: number;
  minPrice: number;
  image: string | null;
};

export async function listAdminProducts(q: string): Promise<AdminProductRow[]> {
  const term = q.trim();
  const { rows } = await db().execute(sql`
    select p.id, p.slug, p.name, p.status, c.name as category,
           count(v.id)::int as variants, coalesce(sum(v.stock), 0)::int as stock, coalesce(min(v.price_mnt), 0)::int as min_price,
           (select url from product_media m where m.product_id = p.id and m.type = 'image' order by position limit 1) as image
    from products p join categories c on c.id = p.category_id
    left join product_variants v on v.product_id = p.id
    where ${term ? sql`(p.name ilike ${"%" + term + "%"} or p.slug ilike ${"%" + term + "%"})` : sql`true`}
    group by p.id, c.name order by p.position, p.id`);
  return (rows as Record<string, unknown>[]).map((r) => ({
    id: n(r.id),
    slug: String(r.slug),
    name: String(r.name),
    status: String(r.status),
    category: String(r.category),
    variants: n(r.variants),
    stock: n(r.stock),
    minPrice: n(r.min_price),
    image: (r.image as string | null) ?? null,
  }));
}

export type ProductForm = {
  id: number | null;
  slug: string;
  name: string;
  description: string;
  highlights: string[];
  categoryId: number;
  brand: string;
  tags: string[];
  specs: ProductSpec[];
  colors: ProductColor[];
  status: "draft" | "active" | "archived";
  seoTitle: string;
  seoDescription: string;
  variants: { id: number | null; sku: string; color: string; size: string; priceMnt: number; compareAtMnt: number | null; stock: number; lowStockThreshold: number }[];
  media: { url: string; alt: string }[];
};

export async function getProductForm(id: number): Promise<ProductForm | null> {
  const { rows } = await db().execute(sql`select * from products where id = ${id}`);
  const p = rows[0] as Record<string, unknown> | undefined;
  if (!p) return null;
  const [{ rows: vs }, { rows: ms }] = await Promise.all([
    db().execute(sql`select * from product_variants where product_id = ${id} order by position, id`),
    db().execute(sql`select url, alt from product_media where product_id = ${id} and type = 'image' order by position, id`),
  ]);
  return {
    id: n(p.id),
    slug: String(p.slug),
    name: String(p.name),
    description: String(p.description),
    highlights: (p.highlights as string[]) ?? [],
    categoryId: n(p.category_id),
    brand: String(p.brand),
    tags: (p.tags as string[]) ?? [],
    specs: (p.specs as ProductSpec[]) ?? [],
    colors: (p.colors as ProductColor[]) ?? [],
    status: p.status as ProductForm["status"],
    seoTitle: String(p.seo_title ?? ""),
    seoDescription: String(p.seo_description ?? ""),
    variants: (vs as Record<string, unknown>[]).map((v) => ({
      id: n(v.id),
      sku: String(v.sku),
      color: String(v.color ?? ""),
      size: String(v.size ?? ""),
      priceMnt: n(v.price_mnt),
      compareAtMnt: v.compare_at_mnt === null ? null : n(v.compare_at_mnt),
      stock: n(v.stock),
      lowStockThreshold: n(v.low_stock_threshold),
    })),
    media: (ms as Record<string, unknown>[]).map((m) => ({ url: String(m.url), alt: String(m.alt) })),
  };
}

export async function listCategoriesForAdmin(): Promise<{ id: number; name: string }[]> {
  const { rows } = await db().execute(sql`select id, name from categories order by position, id`);
  return (rows as Record<string, unknown>[]).map((r) => ({ id: n(r.id), name: String(r.name) }));
}

export type InventoryRow = {
  variantId: number;
  productId: number;
  name: string;
  sku: string;
  color: string | null;
  size: string | null;
  stock: number;
  threshold: number;
  status: string;
};

export async function listInventory(lowOnly: boolean, q: string): Promise<InventoryRow[]> {
  const term = q.trim();
  const { rows } = await db().execute(sql`
    select v.id as variant_id, p.id as product_id, p.name, v.sku, v.color, v.size, v.stock, v.low_stock_threshold, p.status
    from product_variants v join products p on p.id = v.product_id
    where ${lowOnly ? sql`v.stock <= v.low_stock_threshold` : sql`true`}
      and ${term ? sql`(p.name ilike ${"%" + term + "%"} or v.sku ilike ${"%" + term + "%"})` : sql`true`}
    order by p.name, v.position, v.id`);
  return (rows as Record<string, unknown>[]).map((r) => ({
    variantId: n(r.variant_id),
    productId: n(r.product_id),
    name: String(r.name),
    sku: String(r.sku),
    color: (r.color as string | null) ?? null,
    size: (r.size as string | null) ?? null,
    stock: n(r.stock),
    threshold: n(r.low_stock_threshold),
    status: String(r.status),
  }));
}

/* ───────────── finance CSV ───────────── */

export type FinanceRow = {
  kind: "sale" | "refund";
  date: string;
  orderId: number;
  email: string;
  amountMnt: number;
  vatMnt: number;
  invoiceId: string | null;
  bankReference: string | null;
  ebarimtDdtd: string | null;
  note: string;
};

/** Money in (verified QPay payments, by paid_at) and refunds (by created_at) in [from, to) — Ulaanbaatar calendar days. */
export async function financeRows(from: string, to: string): Promise<FinanceRow[]> {
  const { rows } = await db().execute(sql`
    with b as (
      select (${from}::date)::timestamp at time zone 'Asia/Ulaanbaatar' as f,
             ((${to}::date) + 1)::timestamp at time zone 'Asia/Ulaanbaatar' as t
    )
    select 'sale' as kind, p.paid_at as at, o.id as order_id, o.email, p.amount_mnt as amount,
           round(p.amount_mnt * 10.0 / 110)::int as vat, p.invoice_id,
           null::text as bank_reference,
           (select ddtd from ebarimt_receipts where order_id = o.id and status in ('issued', 'cancelled') order by id limit 1) as ddtd,
           case when p.status = 'paid' then o.shipping_method::text else p.status::text end as note
    from payments p join orders o on o.id = p.order_id, b
    where p.status in ('paid', 'paid_needs_refund') and p.paid_at >= b.f and p.paid_at < b.t
    union all
    select 'refund', r.created_at, r.order_id, o.email, -r.amount_mnt, -round(r.amount_mnt * 10.0 / 110)::int,
           null, r.bank_reference, null, r.reason
    from refunds r join orders o on o.id = r.order_id, b where r.created_at >= b.f and r.created_at < b.t
    order by at, order_id`);
  return (rows as Record<string, unknown>[]).map((r) => ({
    kind: r.kind as "sale" | "refund",
    date: iso(r.at)!,
    orderId: n(r.order_id),
    email: String(r.email),
    amountMnt: n(r.amount),
    vatMnt: n(r.vat),
    invoiceId: (r.invoice_id as string | null) ?? null,
    bankReference: (r.bank_reference as string | null) ?? null,
    ebarimtDdtd: (r.ddtd as string | null) ?? null,
    note: String(r.note ?? ""),
  }));
}
