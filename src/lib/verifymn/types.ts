/** Verify.MN QPay API shapes (OpenAPI v1.42.0, https://verify.mn/docs/qpay-invoice/, /qpay-status/, /errors/). */

export type InvoiceStatus = "OPEN" | "PAID" | "EXPIRED";

export type CreateInvoiceBody = {
  /** integer MNT, 100 … 100 000 000 */
  amount: number;
  /** ≤ 100 chars */
  description: string;
  /** https URL; receives a signed GET when paid */
  callbackUrl?: string;
};

export type QpayBankUrl = { name: string; logo: string; link: string };

export type Invoice = {
  invoiceId: string;
  status: InvoiceStatus;
  amount: number;
  description: string;
  qrText?: string;
  /** base64 PNG (live) or a data: URL (mock) */
  qrImage?: string;
  urls?: QpayBankUrl[];
  expiresAt: string;
  paidAt?: string | null;
};

/** Error response: { statusCode, message, code }. status 0 = no HTTP response (timeout / network). */
export class VerifyError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    message: string,
    /** Extra fields of the error body, e.g. { ddtd } on a late IDEMPOTENCY_CONFLICT. */
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "VerifyError";
  }
}

const RETRY_SAME_KEY = new Set(["IDEMPOTENCY_IN_PROGRESS", "THIRD_PARTY", "RESULT_UNKNOWN", "RATE_LIMITED", "UNAVAILABLE", "QUEUE_UNAVAILABLE"]);

/** Safe to resend the exact same request with the same Idempotency-Key. */
export function isRetryable(e: unknown): boolean {
  if (!(e instanceof VerifyError)) return true; // unknown failure: the key makes a resend safe
  return e.status === 0 || e.status >= 500 || RETRY_SAME_KEY.has(e.code);
}

/** Codes that need the owner's attention (A5). */
export function needsAdminAlert(code: string): boolean {
  return ["INSUFFICIENT_BALANCE", "SETTINGS_INCOMPLETE", "UNAUTHORIZED", "SCOPE_NOT_ALLOWED", "IP_NOT_ALLOWED", "ACCOUNT_FROZEN", "SERVICE_DISABLED"].includes(code);
}

export interface QpayGateway {
  readonly mode: "live" | "mock" | "fake";
  createInvoice(body: CreateInvoiceBody, opts: { idempotencyKey: string; timeoutMs?: number }): Promise<Invoice>;
  getInvoice(invoiceId: string, opts?: { timeoutMs?: number }): Promise<Invoice>;
}

/* ───────────── eBarimt (https://verify.mn/docs/ebarimt-receipt/) ───────────── */

export type ReceiptItem = { name: string; qty: number; unitPrice: number };
export type PaymentCode = "BANK_TRANSFER" | "BANK_TRANSFER_QPAY" | "PAYMENT_CARD" | "CASH";

/** Either `items` (≤100 lines, line totals must equal amount) or `name` (one line for the whole amount). */
export type CreateReceiptBody = {
  amount: number;
  name?: string;
  items?: ReceiptItem[];
  /** 7-digit organization registration number → organization receipt */
  customerRegNo?: string;
  /** 8-digit citizen eBarimt code */
  consumerNo?: string;
  paymentCode?: PaymentCode;
};

/**
 * `lottery` / `qrData` arrive only once (null on replays) and Verify.MN says they must NOT be
 * stored in our system: hand them straight to the customer, never persist them.
 */
export type Receipt = {
  ddtd: string;
  status?: "ISSUED";
  amount?: number;
  vat: number;
  lottery?: string | null;
  qrData?: string | null;
  date: string;
};

export interface EbarimtGateway {
  readonly mode: "live" | "mock" | "fake";
  createReceipt(body: CreateReceiptBody, opts: { idempotencyKey: string; timeoutMs?: number }): Promise<Receipt>;
  /** Whole-receipt cancellation (409 ALREADY_RETURNED if done before). */
  returnReceipt(ddtd: string, opts?: { timeoutMs?: number }): Promise<{ ddtd: string; status: "RETURNED" }>;
}
