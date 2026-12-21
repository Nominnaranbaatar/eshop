import { timingSafeEqual } from "node:crypto";
import { envSubset } from "@/lib/env";
import { paymentDeps } from "@/server/orders/deps";
import { sweepConfirmations } from "@/server/email/orders";
import { ordersNeedingReceiptSync } from "@/server/ebarimt";
import { syncReceiptAndNotify } from "@/server/orders/after-paid";
import { reconcile } from "@/server/orders/payments";
import { ebarimtEnabled, ebarimtGateway } from "@/server/verifymn";

/**
 * Backup sweep behind the QPay callback and the pay-page polling. Vercel Cron (vercel.json: daily at
 * 03:00 Ulaanbaatar, the Hobby-plan limit; use every 5 min on Pro) or the Netlify scheduled function
 * (netlify/functions/reconcile.mts, every 5 min).
 * Authorization: Bearer <CRON_SECRET>. Optional ?budget=<ms> (5–56 s) shortens the run for hosts with
 * tighter limits; the work is idempotent, so whatever is left is picked up on the next run.
 */
export const maxDuration = 60;

function authorized(header: string | null): boolean {
  let secret: string;
  try {
    secret = envSubset(["CRON_SECRET"]).CRON_SECRET;
  } catch {
    return false; // not configured → closed
  }
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header ?? "");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

const DEFAULT_BUDGET_MS = 56_000;

function budgetMs(raw: string | null): number {
  const n = Number(raw);
  if (!raw || !Number.isFinite(n)) return DEFAULT_BUDGET_MS;
  return Math.min(DEFAULT_BUDGET_MS, Math.max(5_000, Math.round(n)));
}

export async function GET(request: Request) {
  if (!authorized(request.headers.get("authorization"))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const started = Date.now();
  const budget = budgetMs(new URL(request.url).searchParams.get("budget"));
  const summary = await reconcile(paymentDeps(), { deadlineMs: Math.round(budget * 0.7) });

  // eBarimt: issue missing receipts, resend RESULT_UNKNOWN with the same key, re-issue after refunds.
  const receipts = { synced: 0, failed: 0 };
  if (ebarimtEnabled()) {
    const gw = ebarimtGateway();
    for (const orderId of await ordersNeedingReceiptSync(20)) {
      if (Date.now() - started > budget - 4_000) break;
      const r = await syncReceiptAndNotify(gw, orderId).catch(() => ({ action: "failed" as const }));
      if (r.action === "failed") receipts.failed++;
      else receipts.synced++;
    }
  }

  // Confirmation emails that never reached the provider (after() failed or the payment was found by cron).
  const emails = await sweepConfirmations({ limit: 20, deadline: started + budget });
  return Response.json({ ...summary, receipts, emails }, { headers: { "cache-control": "no-store" } });
}
