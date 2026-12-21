import { sql } from "drizzle-orm";
import { after } from "next/server";
import { db } from "@/db";
import { getApiUser } from "@/lib/auth/session";
import { paymentDeps } from "@/server/orders/deps";
import { afterPayment } from "@/server/orders/after-paid";
import { confirmInvoice } from "@/server/orders/payments";

/**
 * Pay page polling (every 3 s while visible). Owner only. Verify.MN is asked at most once per
 * 3 s per payment (last_checked_at), which also rate-limits a tab that polls too fast.
 */
const MIN_CHECK_INTERVAL_MS = 3_000;

export async function GET(_request: Request, ctx: RouteContext<"/api/payments/[orderId]/status">) {
  const user = await getApiUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });

  const { orderId: raw } = await ctx.params;
  if (!/^\d{1,10}$/.test(raw)) return Response.json({ error: "not_found" }, { status: 404 });
  const orderId = Number(raw);

  const load = async () => {
    const { rows } = await db().execute(sql`
      select o.status as order_status, p.status as payment_status, p.invoice_id, p.last_checked_at
      from orders o left join lateral (select * from payments where order_id = o.id order by id desc limit 1) p on true
      where o.id = ${orderId} and o.user_id = ${user.id}`);
    return rows[0] as
      | { order_status: string; payment_status: string | null; invoice_id: string | null; last_checked_at: string | null }
      | undefined;
  };

  let row = await load();
  if (!row) return Response.json({ error: "not_found" }, { status: 404 });

  const stale = !row.last_checked_at || Date.now() - new Date(row.last_checked_at).getTime() > MIN_CHECK_INTERVAL_MS;
  if (row.payment_status === "open" && row.invoice_id && stale) {
    try {
      const res = await confirmInvoice(paymentDeps(), row.invoice_id, "poll", 2_500);
      if (res.result === "paid" || res.result === "paid_late") after(() => afterPayment(orderId));
      row = (await load()) ?? row;
    } catch {
      // Verify.MN slow/unavailable: report what we know; the next poll or cron retries.
    }
  }

  return Response.json(
    { orderStatus: row.order_status, paymentStatus: row.payment_status },
    { headers: { "cache-control": "no-store" } },
  );
}
