import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/**
 * Visitor identity for AI credits, decided on the server (never the client's visitor_id):
 * GET {region}/v4/events/{event_id} with the secret key (https://docs.fingerprint.com/reference/server-api-get-event).
 * Rejected: bots, replayed events, non-device sources, ruleset blocks, events older than
 * MAX_AGE_MS, events from another site, and any event ID seen before (docs: "Save all event IDs …
 * When a new event ID comes in that is already present in the database, reject the request").
 */

export type FingerprintEvent = {
  timestamp?: number;
  source?: string;
  replayed?: boolean;
  bot?: string;
  url?: string;
  identification?: { visitor_id?: string };
  rule_action?: { type?: string } | null;
};

export type VisitorCheck = { ok: true; visitorId: string } | { ok: false; reason: string };

export const MAX_AGE_MS = 60_000;

export function fingerprintBaseUrl(region: string | undefined): string {
  if (region === "eu") return "https://eu.api.fpjs.io/v4";
  if (region === "ap") return "https://ap.api.fpjs.io/v4";
  return "https://api.fpjs.io/v4";
}

/** Pure decision on a fetched event (unit-tested). */
export function judgeEvent(ev: FingerprintEvent, opts: { now: number; appOrigin: string }): VisitorCheck {
  const visitorId = ev.identification?.visitor_id;
  if (!visitorId) return { ok: false, reason: "no_visitor" };
  if (ev.source !== undefined && ev.source !== "device") return { ok: false, reason: "source" };
  if (ev.replayed) return { ok: false, reason: "replayed" };
  if (ev.bot !== "not_detected") return { ok: false, reason: "bot" };
  if (ev.rule_action?.type === "block") return { ok: false, reason: "blocked" };
  if (typeof ev.timestamp !== "number" || opts.now - ev.timestamp > MAX_AGE_MS || ev.timestamp - opts.now > 10_000) {
    return { ok: false, reason: "stale" };
  }
  try {
    if (ev.url && new URL(ev.url).origin !== opts.appOrigin) return { ok: false, reason: "origin" };
  } catch {
    return { ok: false, reason: "origin" };
  }
  return { ok: true, visitorId };
}

/** Marks the event ID as used; false if it was used before (replay). */
export async function claimEventId(eventId: string, visitorId: string): Promise<boolean> {
  const { rows } = await db().execute(sql`
    insert into fingerprint_events (event_id, visitor_id) values (${eventId}, ${visitorId})
    on conflict (event_id) do nothing returning event_id`);
  return rows.length > 0;
}

export type FingerprintConfig = { secret: string; region?: string; rulesetId?: string; appOrigin: string };

export async function verifyVisitor(eventId: string, cfg: FingerprintConfig, fetchImpl: typeof fetch = fetch): Promise<VisitorCheck> {
  if (!/^[\w.-]{6,128}$/.test(eventId)) return { ok: false, reason: "bad_event_id" };
  const url = new URL(`${fingerprintBaseUrl(cfg.region)}/events/${encodeURIComponent(eventId)}`);
  if (cfg.rulesetId) url.searchParams.set("ruleset_id", cfg.rulesetId);
  let res: Response;
  try {
    res = await fetchImpl(url, { headers: { authorization: `Bearer ${cfg.secret}` }, signal: AbortSignal.timeout(4_000), cache: "no-store" });
  } catch {
    return { ok: false, reason: "unreachable" };
  }
  if (res.status === 404) return { ok: false, reason: "unknown_event" };
  if (!res.ok) return { ok: false, reason: `http_${res.status}` };
  const verdict = judgeEvent((await res.json()) as FingerprintEvent, { now: Date.now(), appOrigin: cfg.appOrigin });
  if (!verdict.ok) return verdict;
  return (await claimEventId(eventId, verdict.visitorId)) ? verdict : { ok: false, reason: "reused" };
}
