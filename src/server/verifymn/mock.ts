import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { lineTotal } from "@/lib/ebarimt";
import { VerifyError, type EbarimtGateway, type Invoice, type InvoiceStatus, type QpayGateway } from "@/lib/verifymn/types";

/** Mock Verify.MN (dev only). Behaves like the real API: idempotent create, OPEN → PAID/EXPIRED. */

type Row = {
  invoice_id: string;
  idempotency_key: string;
  amount: number;
  description: string;
  callback_url: string | null;
  status: InvoiceStatus;
  paid_at: Date | string | null;
  expires_at: Date | string;
};

const iso = (d: Date | string | null) => (d === null ? null : new Date(d).toISOString());

/** Obvious "not a real QR" placeholder so nobody tries to scan it. */
function mockQrImage(invoiceId: string): string {
  const cells: string[] = [];
  let h = 0;
  for (const ch of invoiceId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  for (let y = 0; y < 21; y++)
    for (let x = 0; x < 21; x++) {
      const finder = (x < 7 && y < 7) || (x > 13 && y < 7) || (x < 7 && y > 13);
      h = (h * 1103515245 + 12345) >>> 0;
      if (finder ? x % 6 === 0 || y % 6 === 0 || (x % 7 > 1 && x % 7 < 5 && y % 7 > 1 && y % 7 < 5) : h % 3 === 0)
        cells.push(`<rect x="${x}" y="${y}" width="1" height="1"/>`);
    }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 25 25"><rect x="-2" y="-2" width="25" height="25" fill="#fff"/><g fill="#2b211b">${cells.join("")}</g><text x="10.5" y="12" font-size="3" text-anchor="middle" fill="#b9472b" font-family="sans-serif">MOCK</text></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

function toInvoice(r: Row): Invoice {
  const expired = r.status === "OPEN" && new Date(r.expires_at).getTime() < Date.now();
  return {
    invoiceId: r.invoice_id,
    status: expired ? "EXPIRED" : r.status,
    amount: Number(r.amount),
    description: r.description,
    qrText: `MOCK:${r.invoice_id}`,
    qrImage: mockQrImage(r.invoice_id),
    urls: [
      { name: "Khan Bank (mock)", logo: "", link: `khanbank://q?qPay_QRcode=MOCK:${r.invoice_id}` },
      { name: "Golomt (mock)", logo: "", link: `golomtbank://q?qPay_QRcode=MOCK:${r.invoice_id}` },
    ],
    expiresAt: iso(r.expires_at)!,
    paidAt: iso(r.paid_at),
  };
}

export const mockGateway: QpayGateway = {
  mode: "mock",
  async createInvoice(body, { idempotencyKey }) {
    if (!Number.isInteger(body.amount) || body.amount < 100 || body.amount > 100_000_000 || body.description.length > 100) {
      throw new VerifyError("VALIDATION_FAILED", 400, "invalid body");
    }
    const id = `MOCK-${randomUUID()}`;
    await db().execute(sql`
      insert into mock_qpay_invoices (invoice_id, idempotency_key, amount, description, callback_url, expires_at)
      values (${id}, ${idempotencyKey}, ${body.amount}, ${body.description}, ${body.callbackUrl ?? null}, now() + interval '24 hours')
      on conflict (idempotency_key) do nothing`);
    const { rows } = await db().execute(sql`select * from mock_qpay_invoices where idempotency_key = ${idempotencyKey}`);
    const row = rows[0] as Row;
    if (row.amount !== body.amount || row.description !== body.description || row.callback_url !== (body.callbackUrl ?? null)) {
      throw new VerifyError("IDEMPOTENCY_CONFLICT", 422, "same key, different body");
    }
    return toInvoice(row);
  },
  async getInvoice(invoiceId) {
    const { rows } = await db().execute(sql`select * from mock_qpay_invoices where invoice_id = ${invoiceId}`);
    if (rows.length === 0) throw new VerifyError("NOT_FOUND", 404, "invoice not found");
    return toInvoice(rows[0] as Row);
  },
};

/** Dev route only: simulate the customer paying in their bank app. Returns the callback URL to hit. */
export async function payMockInvoice(invoiceId: string): Promise<{ callbackUrl: string | null; invoice: Invoice } | null> {
  const { rows } = await db().execute(sql`
    update mock_qpay_invoices set status = 'PAID', paid_at = coalesce(paid_at, now())
    where invoice_id = ${invoiceId} and status in ('OPEN', 'PAID') and expires_at > now()
    returning *`);
  const row = rows[0] as Row | undefined;
  return row ? { callbackUrl: row.callback_url, invoice: toInvoice(row) } : null;
}

/**
 * Mock eBarimt: stateless and idempotent — the receipt number is derived from the
 * Idempotency-Key, so a resend returns the same ddtd. Not a real receipt.
 */
export const mockEbarimtGateway: EbarimtGateway = {
  mode: "mock",
  async createReceipt(body, { idempotencyKey }) {
    if (!Number.isInteger(body.amount) || body.amount <= 0) throw new VerifyError("VALIDATION_FAILED", 400, "invalid amount");
    if (body.items ? body.items.length > 100 || lineTotal(body.items) !== body.amount : !body.name) {
      throw new VerifyError("VALIDATION_FAILED", 400, "line totals do not match amount");
    }
    const digest = BigInt("0x" + createHash("sha256").update(idempotencyKey).digest("hex")).toString().slice(0, 33).padEnd(33, "0");
    return {
      ddtd: digest,
      status: "ISSUED",
      amount: body.amount,
      vat: Math.round((body.amount * 10) / 110),
      lottery: body.customerRegNo ? null : `MOCK${digest.slice(0, 6)}`,
      qrData: `MOCK-EBARIMT-${digest}`,
      date: new Date().toISOString(),
    };
  },
  async returnReceipt(ddtd) {
    return { ddtd, status: "RETURNED" };
  },
};
