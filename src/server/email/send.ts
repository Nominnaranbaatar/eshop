import "server-only";
import type { EmailContent } from "@/lib/email/templates";
import { isProductionDeploy } from "@/lib/deploy-env";

/**
 * Resend transport (REST, no SDK). Every send carries an Idempotency-Key, so a retry from
 * after(), cron or a concurrent request can never deliver the same email twice (24 h window).
 *
 * Without RESEND_API_KEY outside production, emails are only logged (subject + tag, never the
 * recipient or body) and count as sent. Production without keys fails, and cron retries.
 */

const RESEND_URL = "https://api.resend.com/emails";
const TIMEOUT_MS = 8_000;

export type SendInput = { to: string; content: EmailContent; idempotencyKey: string; tag: string };
export type SendResult =
  | { ok: true; id: string | null; duplicate?: boolean; dev?: boolean }
  | { ok: false; code: string; retryable: boolean };

const isProduction = () => isProductionDeploy();

export type Transport = (input: SendInput) => Promise<SendResult>;

let override: Transport | null = null;
/** Tests only: capture emails instead of sending. */
export function setEmailTransportForTests(t: Transport | null) {
  override = t;
}

export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim() && process.env.EMAIL_FROM?.trim());
}

async function postOnce(key: string, from: string, input: SendInput): Promise<SendResult> {
  let res: Response;
  try {
    res = await fetch(RESEND_URL, {
      method: "POST",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
        "idempotency-key": input.idempotencyKey,
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject: input.content.subject,
        html: input.content.html,
        text: input.content.text,
        tags: [{ name: "type", value: input.tag }],
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { ok: false, code: "NETWORK", retryable: true };
  }
  if (res.ok) {
    const body = (await res.json().catch(() => ({}))) as { id?: string };
    return { ok: true, id: body.id ?? null };
  }
  const body = (await res.json().catch(() => ({}))) as { name?: string };
  if (res.status === 409) {
    // Same key still in flight → try again later. Same key, different payload → it was already sent.
    if (body.name === "concurrent_idempotent_requests") return { ok: false, code: "CONCURRENT", retryable: true };
    return { ok: true, id: null, duplicate: true };
  }
  const retryable = res.status === 429 || res.status >= 500;
  return { ok: false, code: `HTTP_${res.status}${body.name ? `_${body.name}` : ""}`, retryable };
}

export async function sendEmail(input: SendInput): Promise<SendResult> {
  if (override) return override(input);

  const key = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  if (!key || !from) {
    if (isProduction()) return { ok: false, code: "NOT_CONFIGURED", retryable: true };
    console.info(`[email:dev] ${input.tag}: "${input.content.subject}" (not sent: RESEND_API_KEY / EMAIL_FROM not set)`);
    return { ok: true, id: null, dev: true };
  }

  let r = await postOnce(key, from, input);
  if (!r.ok && r.retryable) {
    await new Promise((res) => setTimeout(res, 1_000));
    r = await postOnce(key, from, input);
  }
  if (!r.ok) console.warn(`[email] ${input.tag} failed: ${r.code}`);
  return r;
}
