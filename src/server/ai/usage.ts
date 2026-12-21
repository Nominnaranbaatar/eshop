import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/**
 * Daily AI credits per visitor (calendar day in Asia/Ulaanbaatar). One atomic statement: the
 * row lock taken by ON CONFLICT … DO UPDATE … WHERE count < limit means N concurrent requests
 * can never get more than `limit` credits.
 */

export type Reservation = { day: string; used: number };

const today = sql`(now() at time zone 'Asia/Ulaanbaatar')::date`;

export async function reserveCredit(visitorId: string, feature: string, limit: number): Promise<Reservation | null> {
  const { rows } = await db().execute(sql`
    insert into ai_usage (visitor_id, feature, day, count) values (${visitorId}, ${feature}, ${today}, 1)
    on conflict (visitor_id, feature, day) do update set count = ai_usage.count + 1
      where ai_usage.count < ${limit}
    returning to_char(day, 'YYYY-MM-DD') as day, count`);
  const r = rows[0] as { day: string; count: number } | undefined;
  return r ? { day: r.day, used: Number(r.count) } : null;
}

/** Give a credit back when the model call failed (same day it was taken from). */
export async function refundCredit(visitorId: string, feature: string, r: Reservation): Promise<void> {
  await db().execute(sql`
    update ai_usage set count = greatest(count - 1, 0)
    where visitor_id = ${visitorId} and feature = ${feature} and day = ${r.day}::date`);
}

export async function creditsLeft(visitorId: string, feature: string, limit: number): Promise<number> {
  const { rows } = await db().execute(sql`
    select count from ai_usage where visitor_id = ${visitorId} and feature = ${feature} and day = ${today}`);
  return Math.max(0, limit - Number((rows[0] as { count: number } | undefined)?.count ?? 0));
}

/** Cron housekeeping: old usage rows and replay-guard IDs. */
export async function pruneAiTables(): Promise<void> {
  await db().execute(sql`delete from ai_usage where day < ${today} - 60`);
  await db().execute(sql`delete from fingerprint_events where used_at < now() - interval '2 days'`);
}
