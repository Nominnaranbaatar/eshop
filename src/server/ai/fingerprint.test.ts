import { describe, expect, it } from "vitest";
import { fingerprintBaseUrl, judgeEvent, MAX_AGE_MS, type FingerprintEvent } from "./fingerprint";

const now = 1_800_000_000_000;
const ok: FingerprintEvent = {
  timestamp: now - 2_000,
  source: "device",
  replayed: false,
  bot: "not_detected",
  url: "https://maison.vercel.app/products",
  identification: { visitor_id: "v123" },
};
const judge = (ev: FingerprintEvent) => judgeEvent(ev, { now, appOrigin: "https://maison.vercel.app" });

describe("judgeEvent", () => {
  it("accepts a fresh human event from our site", () => expect(judge(ok)).toEqual({ ok: true, visitorId: "v123" }));
  it("rejects bots, replays, other sources and ruleset blocks", () => {
    expect(judge({ ...ok, bot: "bad" })).toMatchObject({ ok: false, reason: "bot" });
    expect(judge({ ...ok, bot: "good" })).toMatchObject({ ok: false, reason: "bot" });
    expect(judge({ ...ok, replayed: true })).toMatchObject({ ok: false, reason: "replayed" });
    expect(judge({ ...ok, source: "api" })).toMatchObject({ ok: false, reason: "source" });
    expect(judge({ ...ok, rule_action: { type: "block" } })).toMatchObject({ ok: false, reason: "blocked" });
  });
  it("rejects old events and other origins", () => {
    expect(judge({ ...ok, timestamp: now - MAX_AGE_MS - 1 })).toMatchObject({ ok: false, reason: "stale" });
    expect(judge({ ...ok, url: "https://evil.example/x" })).toMatchObject({ ok: false, reason: "origin" });
    expect(judge({ ...ok, identification: {} })).toMatchObject({ ok: false, reason: "no_visitor" });
  });
  it("region base URLs", () => {
    expect(fingerprintBaseUrl("eu")).toBe("https://eu.api.fpjs.io/v4");
    expect(fingerprintBaseUrl("ap")).toBe("https://ap.api.fpjs.io/v4");
    expect(fingerprintBaseUrl("us")).toBe("https://api.fpjs.io/v4");
  });
});
