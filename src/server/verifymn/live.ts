import "server-only";
import { receiptPayload } from "@/lib/ebarimt";
import { VerifyError, type CreateInvoiceBody, type EbarimtGateway, type Invoice, type QpayGateway, type Receipt } from "@/lib/verifymn/types";

const BASE_URL = "https://api.verify.mn";
const DEFAULT_TIMEOUT_MS = 8_000;

async function request<T>(apiKey: string, path: string, init: RequestInit & { timeoutMs?: number }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${apiKey}`, accept: "application/json", ...init.headers },
      signal: AbortSignal.timeout(init.timeoutMs ?? DEFAULT_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (e) {
    const timeout = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    throw new VerifyError(timeout ? "TIMEOUT" : "NETWORK", 0, timeout ? "Verify.MN timeout" : "Verify.MN unreachable");
  }
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON */
  }
  if (!res.ok) {
    const { code, message, ...rest } = (body ?? {}) as { code?: string; message?: string; statusCode?: number };
    delete rest.statusCode;
    // `message` is Verify.MN's human text (no secrets); never include our request headers.
    throw new VerifyError(code ?? `HTTP_${res.status}`, res.status, message ?? `HTTP ${res.status}`, rest);
  }
  return body as T;
}

export function liveGateway(apiKey: string): QpayGateway & EbarimtGateway {
  return {
    mode: "live",
    createInvoice(body: CreateInvoiceBody, opts) {
      // Field order is fixed so a resend is byte-identical (IDEMPOTENCY_CONFLICT otherwise).
      const payload = JSON.stringify({ amount: body.amount, description: body.description, callbackUrl: body.callbackUrl });
      return request<Invoice>(apiKey, "/qpay/invoices", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": opts.idempotencyKey },
        body: payload,
        timeoutMs: opts.timeoutMs,
      });
    },
    getInvoice(invoiceId, opts) {
      return request<Invoice>(apiKey, `/qpay/invoices/${encodeURIComponent(invoiceId)}`, {
        method: "GET",
        timeoutMs: opts?.timeoutMs,
      });
    },
    createReceipt(body, opts) {
      return request<Receipt>(apiKey, "/ebarimt/receipts", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": opts.idempotencyKey },
        body: receiptPayload(body),
        timeoutMs: opts.timeoutMs,
      });
    },
    returnReceipt(ddtd, opts) {
      return request<{ ddtd: string; status: "RETURNED" }>(apiKey, `/ebarimt/receipts/${encodeURIComponent(ddtd)}`, {
        method: "DELETE",
        timeoutMs: opts?.timeoutMs,
      });
    },
  };
}
