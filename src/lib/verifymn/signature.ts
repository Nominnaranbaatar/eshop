/**
 * Verify.MN callback signature (https://verify.mn/docs/callback/):
 *   x-verify-signature: t=<unix seconds>,s=<hex HMAC-SHA256(secret, "<t>.<path>?<query>")>
 * The path+query are used exactly as received (no percent-decoding). Tolerance ±300 s.
 * Server-side only (node:crypto); never log the header or the secret.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const SIGNATURE_HEADER = "x-verify-signature";
export const SIGNATURE_TOLERANCE_S = 300;

export function signPayload(secret: string, t: number, pathAndQuery: string): string {
  return createHmac("sha256", secret).update(`${t}.${pathAndQuery}`).digest("hex");
}

export function buildSignatureHeader(secret: string, pathAndQuery: string, nowMs = Date.now()): string {
  const t = Math.floor(nowMs / 1000);
  return `t=${t},s=${signPayload(secret, t, pathAndQuery)}`;
}

export type SignatureCheck = { ok: true } | { ok: false; reason: "missing" | "malformed" | "stale" | "mismatch" };

export function parseSignatureHeader(header: string | null): { t: number; s: string } | null {
  if (!header || header.length > 200) return null;
  let t: number | null = null;
  let s: string | null = null;
  for (const part of header.split(",")) {
    const [k, v] = part.trim().split("=", 2);
    if (k === "t" && v && /^\d{1,12}$/.test(v)) t = Number(v);
    if (k === "s" && v && /^[0-9a-f]{64}$/.test(v)) s = v;
  }
  return t !== null && s !== null ? { t, s } : null;
}

/** Accepts the current secret and, during rotation, the previous one. */
export function verifySignature(
  header: string | null,
  pathAndQuery: string,
  secrets: (string | undefined)[],
  nowMs = Date.now(),
): SignatureCheck {
  if (!header) return { ok: false, reason: "missing" };
  const parsed = parseSignatureHeader(header);
  if (!parsed) return { ok: false, reason: "malformed" };
  if (Math.abs(Math.floor(nowMs / 1000) - parsed.t) > SIGNATURE_TOLERANCE_S) return { ok: false, reason: "stale" };

  const given = Buffer.from(parsed.s, "hex");
  let match = false;
  for (const secret of secrets) {
    if (!secret) continue;
    const expected = Buffer.from(signPayload(secret, parsed.t, pathAndQuery), "hex");
    // Evaluate every secret (no early exit) to keep timing uniform.
    if (expected.length === given.length && timingSafeEqual(expected, given)) match = true;
  }
  return match ? { ok: true } : { ok: false, reason: "mismatch" };
}

/** Raw "<path>?<query>" from a request URL string, without re-encoding. */
export function rawPathAndQuery(url: string): string {
  const afterScheme = url.indexOf("://");
  const pathStart = afterScheme === -1 ? 0 : url.indexOf("/", afterScheme + 3);
  if (pathStart === -1) return "/";
  const hash = url.indexOf("#", pathStart);
  return hash === -1 ? url.slice(pathStart) : url.slice(pathStart, hash);
}
