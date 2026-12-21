import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { claimEventId } from "@/server/ai/fingerprint";
import { creditsLeft, refundCredit, reserveCredit } from "@/server/ai/usage";

const visitors: string[] = [];
const visitor = () => {
  const v = `it-${randomUUID()}`;
  visitors.push(v);
  return v;
};

afterAll(async () => {
  const ids = sql.join(visitors.map((v) => sql`${v}`), sql`, `);
  await db().execute(sql`delete from ai_usage where visitor_id in (${ids})`);
  await db().execute(sql`delete from fingerprint_events where visitor_id in (${ids})`);
});

describe("AI daily credits", () => {
  it("10 concurrent requests on 3 credits: exactly 3 succeed", async () => {
    const v = visitor();
    const results = await Promise.all(Array.from({ length: 10 }, () => reserveCredit(v, "chat", 3)));
    expect(results.filter(Boolean)).toHaveLength(3);
    expect(results.filter((r) => r === null)).toHaveLength(7);
    expect(await creditsLeft(v, "chat", 3)).toBe(0);
  });

  it("a refunded credit can be used again; never below zero", async () => {
    const v = visitor();
    const r = (await reserveCredit(v, "chat", 1))!;
    expect(await reserveCredit(v, "chat", 1)).toBeNull();
    await refundCredit(v, "chat", r);
    expect(await creditsLeft(v, "chat", 1)).toBe(1);
    await refundCredit(v, "chat", r);
    expect(await creditsLeft(v, "chat", 1)).toBe(1);
    expect(await reserveCredit(v, "chat", 1)).not.toBeNull();
  });

  it("features and days are counted separately", async () => {
    const v = visitor();
    await db().execute(sql`insert into ai_usage (visitor_id, feature, day, count)
      values (${v}, 'chat', (now() at time zone 'Asia/Ulaanbaatar')::date - 1, 3)`);
    expect(await creditsLeft(v, "chat", 3)).toBe(3);
    await reserveCredit(v, "chat", 3);
    expect(await creditsLeft(v, "visual", 3)).toBe(3);
    expect(await creditsLeft(v, "chat", 3)).toBe(2);
  });

  it("a Fingerprint event ID is accepted once", async () => {
    const v = visitor();
    const id = `it-ev-${randomUUID()}`;
    expect(await claimEventId(id, v)).toBe(true);
    expect(await claimEventId(id, v)).toBe(false);
  });
});
