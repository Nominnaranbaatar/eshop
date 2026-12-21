import { sql } from "drizzle-orm";
import { db } from "@/db";
import { getApiUser } from "@/lib/auth/session";
import { buildSignatureHeader, rawPathAndQuery } from "@/lib/verifymn/signature";
import { payMockInvoice } from "@/server/verifymn/mock";
import { callbackSecrets, verifyMode } from "@/server/verifymn";
import { isProductionDeploy } from "@/lib/deploy-env";

/**
 * DEV ONLY: simulate "customer paid in the bank app" for a mock invoice, then deliver a signed
 * callback exactly like Verify.MN would (so the real callback route is exercised).
 * Disabled unless VERIFY_MN_MODE=mock and not production.
 */
export async function POST(_request: Request, ctx: RouteContext<"/api/dev/mock-pay/[invoiceId]">) {
  if (verifyMode() !== "mock" || isProductionDeploy()) {
    return Response.json({ error: "not_found" }, { status: 404 });
  }
  const user = await getApiUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });

  const { invoiceId } = await ctx.params;
  const { rows } = await db().execute(sql`
    select p.id from payments p join orders o on o.id = p.order_id
    where p.invoice_id = ${invoiceId} and o.user_id = ${user.id}`);
  if (rows.length === 0) return Response.json({ error: "not_found" }, { status: 404 });

  const paid = await payMockInvoice(invoiceId);
  if (!paid?.callbackUrl) return Response.json({ error: "not_payable" }, { status: 409 });

  const u = new URL(paid.callbackUrl);
  u.searchParams.set("invoiceId", paid.invoice.invoiceId);
  u.searchParams.set("status", "PAID");
  u.searchParams.set("amount", String(paid.invoice.amount));
  u.searchParams.set("paidAt", paid.invoice.paidAt ?? new Date().toISOString());
  const target = u.toString();

  const res = await fetch(target, {
    headers: { "x-verify-signature": buildSignatureHeader(callbackSecrets()[0]!, rawPathAndQuery(target)) },
    cache: "no-store",
  });
  return Response.json({ callbackStatus: res.status }, { status: res.ok ? 200 : 502 });
}
