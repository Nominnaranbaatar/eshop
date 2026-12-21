import { sql } from "drizzle-orm";
import { after } from "next/server";
import { db } from "@/db";
import { rawPathAndQuery, SIGNATURE_HEADER, verifySignature } from "@/lib/verifymn/signature";
import { VerifyError } from "@/lib/verifymn/types";
import { paymentDeps } from "@/server/orders/deps";
import { confirmInvoice } from "@/server/orders/payments";
import { afterPayment } from "@/server/orders/after-paid";
import { callbackSecrets } from "@/server/verifymn";

/**
 * Verify.MN "invoice paid" callback (GET, signed). Must answer 2xx within 3 s; on non-2xx it
 * retries after 1 m, 5 m, 30 m, 2 h. The query string is never trusted for the outcome: we
 * re-read the invoice from Verify.MN and apply that. Logs never contain the signature or secret.
 */
export async function GET(request: Request) {
  const pathAndQuery = rawPathAndQuery(request.url);
  const check = verifySignature(request.headers.get(SIGNATURE_HEADER), pathAndQuery, callbackSecrets());
  if (!check.ok) {
    console.warn(`[qpay-callback] rejected: ${check.reason}`);
    return Response.json({ ok: false }, { status: 401 });
  }

  const url = new URL(request.url);
  const order = url.searchParams.get("order");
  const invoiceId = url.searchParams.get("invoiceId");
  if (!order || !/^\d{1,10}$/.test(order) || !invoiceId || invoiceId.length > 100) {
    return Response.json({ ok: false }, { status: 400 });
  }

  // The invoice must be ours and belong to the order named in our own callbackUrl.
  const { rows } = await db().execute(sql`
    select id from payments where invoice_id = ${invoiceId} and order_id = ${Number(order)}`);
  if (rows.length === 0) {
    console.warn(`[qpay-callback] unknown invoice for order ${order}`);
    return Response.json({ ok: false }, { status: 404 });
  }

  try {
    const res = await confirmInvoice(paymentDeps(), invoiceId, "callback", 1_500);
    if (res.result === "paid" || res.result === "paid_late") {
      const orderId = Number(order);
      // eBarimt + confirmation email after the 2xx response (Verify.MN wants an answer within 3 s).
      after(() => afterPayment(orderId));
    }
    return Response.json({ ok: true, result: res.result });
  } catch (e) {
    // Could not verify with Verify.MN right now: let it retry (and cron will check too).
    console.warn(`[qpay-callback] verify failed: ${e instanceof VerifyError ? e.code : "UNKNOWN"}`);
    return Response.json({ ok: false }, { status: 503 });
  }
}
