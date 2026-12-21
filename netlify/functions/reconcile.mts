/**
 * Netlify scheduled function: the Netlify counterpart of the Vercel cron in vercel.json.
 * Calls /api/cron/reconcile every 5 minutes. Scheduled functions stop after 30 s, so the route is
 * asked to finish within 25 s (?budget=25000); unfinished work is picked up by the next run.
 * Runs on published production deploys only (Netlify does not schedule previews).
 * Needs CRON_SECRET in the site's environment variables (Functions scope).
 */
export default async function reconcile(): Promise<Response> {
  const base = process.env.URL; // the site's main URL, set by Netlify
  const secret = process.env.CRON_SECRET;
  if (!base || !secret) {
    console.error("[cron] URL or CRON_SECRET is not set; skipping");
    return new Response("not configured", { status: 500 });
  }
  const res = await fetch(new URL("/api/cron/reconcile?budget=25000", base), {
    headers: { authorization: `Bearer ${secret}` },
    signal: AbortSignal.timeout(28_000),
  });
  const body = await res.text();
  if (!res.ok) console.error(`[cron] reconcile ${res.status}: ${body.slice(0, 300)}`);
  else console.log(`[cron] reconcile ok: ${body.slice(0, 300)}`);
  return new Response(null, { status: res.ok ? 204 : 502 });
}

export const config = { schedule: "*/5 * * * *" };
