import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { QpayUrl, ShippingAddress } from "@/db/schema";

export type PayView = {
  orderId: number;
  orderStatus: string;
  totalMnt: number;
  subtotalMnt: number;
  shippingMnt: number;
  taxMnt: number;
  holdExpiresAt: string | null;
  createdAt: string;
  address: ShippingAddress;
  shippingMethod: string;
  payment: {
    id: number;
    status: string;
    invoiceId: string | null;
    qrImage: string | null;
    urls: QpayUrl[];
    expiresAt: string | null;
    error: string | null;
  } | null;
  items: { name: string; slug: string; qty: number; unitPriceMnt: number; options: { color?: string | null; size?: string | null }; imageUrl: string | null }[];
};

const iso = (d: unknown) => (d ? new Date(d as string).toISOString() : null);

/** Order + latest payment, only if it belongs to `userId` (otherwise null → 404). */
export async function getPayView(userId: string, orderId: number): Promise<PayView | null> {
  const { rows } = await db().execute(sql`
    select o.id, o.status, o.total_mnt, o.subtotal_mnt, o.shipping_mnt, o.tax_mnt, o.hold_expires_at, o.created_at,
           o.shipping_address, o.shipping_method,
           p.id as payment_id, p.status as payment_status, p.invoice_id, p.qr_image, p.urls, p.expires_at, p.error
    from orders o
    left join lateral (select * from payments where order_id = o.id order by id desc limit 1) p on true
    where o.id = ${orderId} and o.user_id = ${userId}`);
  const r = rows[0] as Record<string, unknown> | undefined;
  if (!r) return null;
  const { rows: items } = await db().execute(sql`
    select product_name, product_slug, qty, unit_price_mnt, options, image_url
    from order_items where order_id = ${orderId} order by id`);
  return {
    orderId: Number(r.id),
    orderStatus: String(r.status),
    totalMnt: Number(r.total_mnt),
    subtotalMnt: Number(r.subtotal_mnt),
    shippingMnt: Number(r.shipping_mnt),
    taxMnt: Number(r.tax_mnt),
    holdExpiresAt: iso(r.hold_expires_at),
    createdAt: iso(r.created_at)!,
    address: r.shipping_address as ShippingAddress,
    shippingMethod: String(r.shipping_method),
    payment: r.payment_id
      ? {
          id: Number(r.payment_id),
          status: String(r.payment_status),
          invoiceId: (r.invoice_id as string | null) ?? null,
          qrImage: (r.qr_image as string | null) ?? null,
          urls: (r.urls as QpayUrl[] | null) ?? [],
          expiresAt: iso(r.expires_at),
          error: (r.error as string | null) ?? null,
        }
      : null,
    items: (items as Record<string, unknown>[]).map((i) => ({
      name: String(i.product_name),
      slug: String(i.product_slug),
      qty: Number(i.qty),
      unitPriceMnt: Number(i.unit_price_mnt),
      options: (i.options as { color?: string | null; size?: string | null }) ?? {},
      imageUrl: (i.image_url as string | null) ?? null,
    })),
  };
}

/** Prefill the checkout form with the user's last address. */
export async function getLastAddress(userId: string): Promise<(ShippingAddress & { shippingMethod: string }) | null> {
  const { rows } = await db().execute(sql`
    select shipping_address, shipping_method from orders where user_id = ${userId} order by id desc limit 1`);
  const r = rows[0] as { shipping_address: ShippingAddress; shipping_method: string } | undefined;
  return r ? { ...r.shipping_address, shippingMethod: r.shipping_method } : null;
}

export type AccountOrder = {
  id: number;
  status: string;
  totalMnt: number;
  refundedMnt: number;
  itemCount: number;
  createdAt: string;
  holdExpiresAt: string | null;
  paymentStatus: string | null;
  firstImage: string | null;
};

/** The user's orders, newest first. `payable` = pending with a live invoice and hold. */
export async function listAccountOrders(userId: string, limit = 50): Promise<AccountOrder[]> {
  const { rows } = await db().execute(sql`
    select o.id, o.status, o.total_mnt, o.refunded_mnt, o.created_at, o.hold_expires_at,
           (select coalesce(sum(qty), 0)::int from order_items where order_id = o.id) as item_count,
           (select image_url from order_items where order_id = o.id order by id limit 1) as first_image,
           (select status from payments where order_id = o.id order by id desc limit 1) as payment_status
    from orders o where o.user_id = ${userId} order by o.id desc limit ${limit}`);
  return (rows as Record<string, unknown>[]).map((r) => ({
    id: Number(r.id),
    status: String(r.status),
    totalMnt: Number(r.total_mnt),
    refundedMnt: Number(r.refunded_mnt),
    itemCount: Number(r.item_count),
    createdAt: iso(r.created_at)!,
    holdExpiresAt: iso(r.hold_expires_at),
    paymentStatus: (r.payment_status as string | null) ?? null,
    firstImage: (r.first_image as string | null) ?? null,
  }));
}

export function isPayable(o: { status: string; holdExpiresAt: string | null; paymentStatus: string | null }): boolean {
  return (
    o.status === "pending" &&
    (o.paymentStatus === "open" || o.paymentStatus === "creating") &&
    !!o.holdExpiresAt &&
    new Date(o.holdExpiresAt).getTime() > Date.now()
  );
}

export type AccountOrderDetail = Omit<PayView, "items"> & {
  refundedMnt: number;
  paidAt: string | null;
  carrier: string | null;
  trackingNumber: string | null;
  events: { status: string | null; createdAt: string }[];
  items: (PayView["items"][number] & { productId: number | null })[];
};

/** Owner-only order detail (null for missing *and* someone else's → same 404). */
export async function getAccountOrder(userId: string, orderId: number): Promise<AccountOrderDetail | null> {
  const base = await getPayView(userId, orderId);
  if (!base) return null;
  const [{ rows: o }, { rows: ev }, { rows: it }] = await Promise.all([
    db().execute(sql`select refunded_mnt, paid_at, carrier, tracking_number from orders where id = ${orderId}`),
    db().execute(sql`select status, created_at from order_events where order_id = ${orderId} and status is not null order by created_at, id`),
    db().execute(sql`select product_id from order_items where order_id = ${orderId} order by id`),
  ]);
  const r = o[0] as Record<string, unknown>;
  return {
    ...base,
    refundedMnt: Number(r.refunded_mnt),
    paidAt: iso(r.paid_at),
    carrier: (r.carrier as string | null) ?? null,
    trackingNumber: (r.tracking_number as string | null) ?? null,
    events: (ev as Record<string, unknown>[]).map((e) => ({ status: (e.status as string | null) ?? null, createdAt: iso(e.created_at)! })),
    items: base.items.map((i, idx) => ({ ...i, productId: (it[idx] as { product_id: number | null } | undefined)?.product_id ?? null })),
  };
}
