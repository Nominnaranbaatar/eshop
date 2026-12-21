import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildSignatureHeader, parseSignatureHeader, rawPathAndQuery, signPayload, verifySignature } from "./signature";

const SECRET = "test-secret-current";
const OLD = "test-secret-previous";
const PQ = "/api/verify/qpay/callback?order=1042&invoiceId=inv_1&status=PAID&amount=180000&paidAt=2026-10-12T06%3A31%3A02.000Z";
const NOW = Date.UTC(2026, 11, 19, 6, 0, 0);

describe("Verify.MN callback signature", () => {
  it("matches the documented formula HMAC-SHA256(secret, `${t}.${path}?${query}`)", () => {
    const t = 1_766_124_000;
    const expected = createHmac("sha256", SECRET).update(`${t}.${PQ}`).digest("hex");
    expect(signPayload(SECRET, t, PQ)).toBe(expected);
    expect(expected).toMatch(/^[0-9a-f]{64}$/);
  });

  it("accepts a fresh signature", () => {
    expect(verifySignature(buildSignatureHeader(SECRET, PQ, NOW), PQ, [SECRET], NOW)).toEqual({ ok: true });
  });

  it("accepts the previous secret during rotation", () => {
    expect(verifySignature(buildSignatureHeader(OLD, PQ, NOW), PQ, [SECRET, OLD], NOW)).toEqual({ ok: true });
  });

  it("rejects a wrong secret", () => {
    expect(verifySignature(buildSignatureHeader("nope", PQ, NOW), PQ, [SECRET, OLD], NOW)).toEqual({
      ok: false,
      reason: "mismatch",
    });
  });

  it("rejects a tampered query (e.g. amount changed)", () => {
    const header = buildSignatureHeader(SECRET, PQ, NOW);
    expect(verifySignature(header, PQ.replace("amount=180000", "amount=100"), [SECRET], NOW).ok).toBe(false);
  });

  it("rejects stale and future timestamps beyond ±5 minutes", () => {
    const header = buildSignatureHeader(SECRET, PQ, NOW);
    expect(verifySignature(header, PQ, [SECRET], NOW + 301_000)).toEqual({ ok: false, reason: "stale" });
    expect(verifySignature(header, PQ, [SECRET], NOW - 301_000)).toEqual({ ok: false, reason: "stale" });
    expect(verifySignature(header, PQ, [SECRET], NOW + 299_000)).toEqual({ ok: true });
  });

  it("rejects missing and malformed headers", () => {
    expect(verifySignature(null, PQ, [SECRET], NOW)).toEqual({ ok: false, reason: "missing" });
    expect(verifySignature("t=abc,s=zz", PQ, [SECRET], NOW)).toEqual({ ok: false, reason: "malformed" });
    expect(parseSignatureHeader("s=" + "a".repeat(64))).toBeNull();
  });

  it("never matches when no secret is configured", () => {
    expect(verifySignature(buildSignatureHeader(SECRET, PQ, NOW), PQ, [undefined, ""], NOW).ok).toBe(false);
  });

  it("extracts the raw path and query without decoding", () => {
    expect(rawPathAndQuery(`https://shop.example${PQ}`)).toBe(PQ);
    expect(rawPathAndQuery("https://shop.example/api/x")).toBe("/api/x");
    expect(rawPathAndQuery("https://shop.example/a?b=%2F#frag")).toBe("/a?b=%2F");
  });
});
