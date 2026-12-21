"use server";

import { refresh, updateTag } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { getApiAdmin } from "@/lib/auth/session";
import { issueKey, productSchema } from "@/lib/admin/product-schema";
import { ORDER_STATUSES } from "@/lib/orders/state";
import { mn } from "@/lib/i18n/mn";
import { ProductSaveError, saveProduct, setVariantStock } from "@/server/admin/products";
import { retryFailedReceipt } from "@/server/ebarimt";
import { sendRefundEmail, sendStatusEmail } from "@/server/email/orders";
import { deliverLottery, syncReceiptAndNotify } from "@/server/orders/after-paid";
import { addOrderNote, AdminOrderError, adminSetStatus, recordRefund } from "@/server/orders/admin";
import { ebarimtEnabled, ebarimtGateway } from "@/server/verifymn";
import { normalizePhone } from "@/lib/checkout/order";
import { paymentDeps } from "@/server/orders/deps";
import { createLiveTestOrder } from "@/server/orders/live-test";

/** Every admin action re-checks the role (never trust that the page was admin-only). */
type Result = { ok: true } | { ok: false; error: string; fieldErrors?: Record<string, string> };

const t = mn.admin;
const orderId = z.number().int().positive().max(2_147_483_647);

function orderError(e: unknown): Result {
  if (e instanceof AdminOrderError) return { ok: false, error: t.orderErrors[e.code] };
  console.error("[admin] order action failed", e instanceof Error ? e.message : "unknown");
  return { ok: false, error: t.genericError };
}

const statusInput = z.object({
  orderId,
  to: z.enum(ORDER_STATUSES),
  carrier: z.string().trim().max(60).optional(),
  trackingNumber: z.string().trim().max(80).optional(),
  note: z.string().trim().max(500).optional(),
});

export async function setOrderStatusAction(input: z.input<typeof statusInput>): Promise<Result> {
  const admin = await getApiAdmin();
  if (!admin) return { ok: false, error: t.forbidden };
  const p = statusInput.safeParse(input);
  if (!p.success) return { ok: false, error: t.genericError };
  try {
    const status = await adminSetStatus(admin.id, p.data.orderId, p.data.to, {
      carrier: p.data.carrier || null,
      trackingNumber: p.data.trackingNumber || null,
      note: p.data.note || null,
    });
    if (status === "shipped" || status === "delivered") after(() => sendStatusEmail(p.data.orderId, status));
    refresh();
    return { ok: true };
  } catch (e) {
    return orderError(e);
  }
}

const refundInput = z.object({
  orderId,
  amountMnt: z.coerce.number().int().min(1).max(100_000_000),
  reason: z.string().trim().min(2).max(300),
  bankReference: z.string().trim().min(3).max(80),
  restock: z.array(z.object({ orderItemId: z.number().int().positive(), qty: z.coerce.number().int().min(0).max(99) })).max(100),
});

export async function recordRefundAction(input: z.input<typeof refundInput>): Promise<Result> {
  const admin = await getApiAdmin();
  if (!admin) return { ok: false, error: t.forbidden };
  const p = refundInput.safeParse(input);
  if (!p.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of p.error.issues) fieldErrors[String(i.path[0])] ??= t.refund.fieldError;
    return { ok: false, error: t.refund.fieldError, fieldErrors };
  }
  try {
    const { refundId } = await recordRefund(admin.id, p.data);
    after(async () => {
      // Return / re-issue the receipt after responding (cron retries anything left), then tell the customer.
      if (ebarimtEnabled()) {
        await syncReceiptAndNotify(ebarimtGateway(), p.data.orderId, `admin:${admin.id}`).catch(() => undefined);
      }
      await sendRefundEmail(refundId);
    });
    updateTag("products"); // restocked quantities show on the storefront
    return { ok: true };
  } catch (e) {
    return orderError(e);
  }
}

export async function addOrderNoteAction(input: { orderId: number; note: string }): Promise<Result> {
  const admin = await getApiAdmin();
  if (!admin) return { ok: false, error: t.forbidden };
  const p = z.object({ orderId, note: z.string().trim().min(1).max(1_000) }).safeParse(input);
  if (!p.success) return { ok: false, error: t.genericError };
  await addOrderNote(admin.id, p.data.orderId, p.data.note);
  refresh();
  return { ok: true };
}

export async function syncEbarimtAction(input: { orderId: number; retryFailed?: boolean }): Promise<Result> {
  const admin = await getApiAdmin();
  if (!admin) return { ok: false, error: t.forbidden };
  const p = z.object({ orderId, retryFailed: z.boolean().optional() }).safeParse(input);
  if (!p.success) return { ok: false, error: t.genericError };
  if (!ebarimtEnabled()) return { ok: false, error: t.ebarimt.disabled };
  const gw = ebarimtGateway();
  const r = p.data.retryFailed
    ? await retryFailedReceipt(gw, p.data.orderId, admin.id)
    : await syncReceiptAndNotify(gw, p.data.orderId, `admin:${admin.id}`);
  if (p.data.retryFailed) after(() => deliverLottery(p.data.orderId, r));
  refresh();
  return r.action === "failed" || r.action === "pending" ? { ok: false, error: `${t.ebarimt.notDone}: ${r.error ?? ""}` } : { ok: true };
}

export async function saveProductAction(input: unknown): Promise<Result & { id?: number }> {
  const admin = await getApiAdmin();
  if (!admin) return { ok: false, error: t.forbidden };
  const p = productSchema.safeParse(input);
  const messages = t.productErrors as Record<string, string>;
  if (!p.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of p.error.issues) fieldErrors[issueKey(i.path)] ??= messages[i.message] ?? t.genericError;
    return { ok: false, error: t.fixErrors, fieldErrors };
  }
  // Only our own placeholders or the configured ImageKit endpoint (next/image remotePatterns).
  const endpoint = process.env.NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT?.replace(/\/?$/, "/");
  const badMedia = p.data.media.findIndex((m) => m.url.startsWith("https://") && !(endpoint && m.url.startsWith(endpoint)));
  if (badMedia >= 0) {
    return { ok: false, error: t.fixErrors, fieldErrors: { [`media.${badMedia}.url`]: messages.mediaHost } };
  }
  try {
    const id = await saveProduct(p.data);
    updateTag("products");
    return { ok: true, id };
  } catch (e) {
    if (e instanceof ProductSaveError) {
      const fieldErrors = Object.fromEntries(Object.entries(e.fieldErrors).map(([k, v]) => [k, messages[v] ?? t.genericError]));
      return { ok: false, error: fieldErrors.form ?? t.fixErrors, fieldErrors };
    }
    console.error("[admin] save product failed", e instanceof Error ? e.message : "unknown");
    return { ok: false, error: t.genericError };
  }
}

export async function setStockAction(input: { variantId: number; stock: number }): Promise<Result> {
  const admin = await getApiAdmin();
  if (!admin) return { ok: false, error: t.forbidden };
  const p = z.object({ variantId: z.number().int().positive(), stock: z.number().int().min(0).max(1_000_000) }).safeParse(input);
  if (!p.success) return { ok: false, error: t.inventory.invalid };
  const ok = await setVariantStock(p.data.variantId, p.data.stock);
  if (!ok) return { ok: false, error: t.genericError };
  updateTag("products");
  return { ok: true };
}

/** Launch smoke test: a real 100₮ order for the admin (docs/RUNBOOK_100MNT.md). */
export async function createLiveTestOrderAction(input: { phone: string }): Promise<Result & { orderId?: number }> {
  const admin = await getApiAdmin();
  if (!admin) return { ok: false, error: t.forbidden };
  const phone = normalizePhone(String(input?.phone ?? ""));
  if (!phone) return { ok: false, error: t.liveTest.invalidPhone };
  try {
    const r = await createLiveTestOrder(paymentDeps(), { id: admin.id, email: admin.email }, phone);
    if (r.payment?.status === "create_failed") return { ok: false, error: t.liveTest.failed };
    return { ok: true, orderId: r.orderId };
  } catch (e) {
    console.error("[admin] live test failed", e instanceof Error ? e.message : "unknown");
    return { ok: false, error: t.liveTest.failed };
  }
}
