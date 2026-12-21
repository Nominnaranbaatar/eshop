/**
 * Transactional email templates (pure: no I/O, unit-tested). Mongolian only.
 * Inline styles and tables only: email clients ignore <style> blocks and modern CSS.
 * Every interpolated value goes through `esc` — order data comes from customers.
 */
import { STORE_NAME } from "@/lib/config";
import { colorLabel, formatDate, formatMnt, formatOrderNumber } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";

export type EmailContent = { subject: string; html: string; text: string };

export type EmailOrder = {
  id: number;
  fullName: string;
  createdAt: string;
  items: { name: string; qty: number; unitPriceMnt: number; options: { color?: string | null; size?: string | null } }[];
  subtotalMnt: number;
  shippingMnt: number;
  taxMnt: number;
  totalMnt: number;
  shippingMethod: string;
  address: { province: string; district: string; khoroo: string; line: string; phone: string };
};

const C = { bg: "#f6f2ec", card: "#ffffff", ink: "#3b2f27", muted: "#7b6e63", line: "#e7dfd5", accent: "#3b2f27" };

export function esc(s: string | number): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function layout(opts: { preheader: string; heading: string; body: string; cta?: { href: string; label: string } }): string {
  const cta = opts.cta
    ? `<tr><td style="padding:8px 32px 28px"><a href="${esc(opts.cta.href)}" style="display:inline-block;background:${C.accent};color:#fff;text-decoration:none;padding:12px 24px;border-radius:999px;font-size:14px">${esc(opts.cta.label)}</a></td></tr>`
    : "";
  return `<!DOCTYPE html><html lang="mn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(opts.heading)}</title></head>
<body style="margin:0;padding:0;background:${C.bg};font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${C.ink}">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(opts.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:${C.card};border-radius:16px;overflow:hidden">
<tr><td style="padding:28px 32px 8px;font-family:Georgia,serif;font-size:22px;font-style:italic">${esc(STORE_NAME)}</td></tr>
<tr><td style="padding:8px 32px 4px;font-family:Georgia,serif;font-size:24px;line-height:1.3">${esc(opts.heading)}</td></tr>
<tr><td style="padding:8px 32px 20px;font-size:15px;line-height:1.6">${opts.body}</td></tr>
${cta}
<tr><td style="padding:20px 32px;border-top:1px solid ${C.line};font-size:12px;color:${C.muted};line-height:1.5">Энэ имэйлийг ${esc(STORE_NAME)} дэлгүүрт хийсэн таны захиалгын талаар автоматаар илгээв. Хариу бичих шаардлагагүй.</td></tr>
</table></td></tr></table></body></html>`;
}

const optionText = (o: EmailOrder["items"][number]["options"]) => [colorLabel(o.color, mn.colors), o.size].filter(Boolean).join(" · ");

function itemsTable(order: EmailOrder): string {
  const rows = order.items
    .map((i) => {
      const opt = optionText(i.options);
      return `<tr><td style="padding:8px 0;border-bottom:1px solid ${C.line}">${esc(i.name)}${opt ? `<br><span style="color:${C.muted};font-size:13px">${esc(opt)}</span>` : ""}</td>
<td style="padding:8px 0;border-bottom:1px solid ${C.line};text-align:center;white-space:nowrap">× ${esc(i.qty)}</td>
<td style="padding:8px 0;border-bottom:1px solid ${C.line};text-align:right;white-space:nowrap">${esc(formatMnt(i.unitPriceMnt * i.qty))}</td></tr>`;
    })
    .join("");
  const line = (label: string, value: string, strong = false) =>
    `<tr><td colspan="2" style="padding:4px 0;${strong ? "font-weight:600" : `color:${C.muted}`}">${esc(label)}</td><td style="padding:4px 0;text-align:right;${strong ? "font-weight:600" : ""}">${esc(value)}</td></tr>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;margin:12px 0">${rows}
${line("Барааны дүн", formatMnt(order.subtotalMnt))}
${line("Хүргэлт", order.shippingMnt === 0 ? "Үнэгүй" : formatMnt(order.shippingMnt))}
${line("Нийт", formatMnt(order.totalMnt), true)}
<tr><td colspan="3" style="padding:2px 0;color:${C.muted};font-size:12px">Үүнд НӨАТ ${esc(formatMnt(order.taxMnt))}</td></tr></table>`;
}

function itemsText(order: EmailOrder): string {
  const lines = order.items.map((i) => {
    const opt = optionText(i.options);
    return `- ${i.name}${opt ? ` (${opt})` : ""} × ${i.qty} — ${formatMnt(i.unitPriceMnt * i.qty)}`;
  });
  return [
    ...lines,
    `Барааны дүн: ${formatMnt(order.subtotalMnt)}`,
    `Хүргэлт: ${order.shippingMnt === 0 ? "Үнэгүй" : formatMnt(order.shippingMnt)}`,
    `Нийт: ${formatMnt(order.totalMnt)} (үүнд НӨАТ ${formatMnt(order.taxMnt)})`,
  ].join("\n");
}

const addressText = (a: EmailOrder["address"]) => [a.province, a.district, a.khoroo, a.line].filter(Boolean).join(", ");
const shippingLabel = (m: string) => mn.checkout.methods[m as keyof typeof mn.checkout.methods] ?? m;

export type ReceiptInfo = { lottery: string | null } | null;

function receiptHtml(r: ReceiptInfo): string {
  if (!r?.lottery) return "";
  return `<p style="margin:16px 0 0;padding:12px 16px;background:${C.bg};border-radius:12px">И-баримтын сугалааны дугаар: <strong style="font-family:monospace;font-size:16px">${esc(r.lottery)}</strong><br><span style="color:${C.muted};font-size:13px">ebarimt.mn эсвэл И-баримт апп-д бүртгүүлээрэй. Энэ дугаарыг бид хадгалдаггүй тул имэйлээ хадгална уу.</span></p>`;
}
const receiptText = (r: ReceiptInfo) =>
  r?.lottery ? `\nИ-баримтын сугалааны дугаар: ${r.lottery}\n(ebarimt.mn-д бүртгүүлнэ үү. Бид энэ дугаарыг хадгалдаггүй.)\n` : "";

export function orderConfirmationEmail(order: EmailOrder, orderUrl: string, receipt: ReceiptInfo = null): EmailContent {
  const no = formatOrderNumber(order.id);
  const body = `<p style="margin:0 0 12px">Сайн байна уу, ${esc(order.fullName)}. Таны төлбөр амжилттай орж, захиалга баталгаажлаа.</p>
<p style="margin:0;color:${C.muted};font-size:13px">Захиалга ${esc(no)} · ${esc(formatDate(order.createdAt))}</p>
${itemsTable(order)}
<p style="margin:12px 0 0"><strong>Хүргэлт:</strong> ${esc(shippingLabel(order.shippingMethod))}<br>${esc(addressText(order.address))}<br>Утас: ${esc(order.address.phone)}</p>
${receiptHtml(receipt)}`;
  const text = `Сайн байна уу, ${order.fullName}.
Таны төлбөр амжилттай орж, ${no} захиалга баталгаажлаа.

${itemsText(order)}

Хүргэлт: ${shippingLabel(order.shippingMethod)}
${addressText(order.address)}
Утас: ${order.address.phone}
${receiptText(receipt)}
Захиалгаа харах: ${orderUrl}`;
  return {
    subject: `${no} захиалга баталгаажлаа — ${STORE_NAME}`,
    html: layout({ preheader: `${no}: ${formatMnt(order.totalMnt)} төлөгдлөө`, heading: "Захиалга баталгаажлаа", body, cta: { href: orderUrl, label: "Захиалгаа харах" } }),
    text,
  };
}

/** Sent when the receipt is issued after the confirmation email already went out (cron retry). */
export function receiptEmail(orderId: number, lottery: string, orderUrl: string): EmailContent {
  const no = formatOrderNumber(orderId);
  return {
    subject: `${no} — И-баримт олгогдлоо`,
    html: layout({
      preheader: `${no} захиалгын И-баримт`,
      heading: "И-баримт олгогдлоо",
      body: `<p style="margin:0">${esc(no)} захиалгын И-баримт олгогдлоо.</p>${receiptHtml({ lottery })}`,
      cta: { href: orderUrl, label: "Захиалгаа харах" },
    }),
    text: `${no} захиалгын И-баримт олгогдлоо.\n${receiptText({ lottery })}\n${orderUrl}`,
  };
}

export function shippedEmail(
  order: Pick<EmailOrder, "id" | "fullName" | "shippingMethod">,
  tracking: { carrier: string | null; trackingNumber: string | null },
  orderUrl: string,
): EmailContent {
  const no = formatOrderNumber(order.id);
  const ship = shippingEta(order.shippingMethod);
  const trackLine = [tracking.carrier, tracking.trackingNumber].filter(Boolean).join(" · ");
  return {
    subject: `${no} захиалга замдаа гарлаа`,
    html: layout({
      preheader: `${no} хүргэлтэд гарлаа`,
      heading: "Захиалга тань замдаа гарлаа",
      body: `<p style="margin:0 0 12px">Сайн байна уу, ${esc(order.fullName)}. ${esc(no)} захиалгыг хүргэлтэд гаргалаа.</p>
${ship ? `<p style="margin:0 0 8px">Хүлээгдэх хугацаа: ${esc(ship)}</p>` : ""}
${trackLine ? `<p style="margin:0">Хүргэлтийн мэдээлэл: <strong>${esc(trackLine)}</strong></p>` : ""}`,
      cta: { href: orderUrl, label: "Захиалгаа харах" },
    }),
    text: `Сайн байна уу, ${order.fullName}. ${no} захиалгыг хүргэлтэд гаргалаа.\n${ship ? `Хүлээгдэх хугацаа: ${ship}\n` : ""}${trackLine ? `Хүргэлтийн мэдээлэл: ${trackLine}\n` : ""}\n${orderUrl}`,
  };
}

export function deliveredEmail(order: Pick<EmailOrder, "id" | "fullName">, orderUrl: string): EmailContent {
  const no = formatOrderNumber(order.id);
  return {
    subject: `${no} захиалга хүргэгдлээ`,
    html: layout({
      preheader: `${no} хүргэгдлээ`,
      heading: "Захиалга хүргэгдлээ",
      body: `<p style="margin:0 0 12px">Сайн байна уу, ${esc(order.fullName)}. ${esc(no)} захиалга тань хүргэгдлээ. Манайхаас худалдан авалт хийсэнд баярлалаа.</p>
<p style="margin:0">Барааны талаарх сэтгэгдлээ үлдээвэл бусад худалдан авагчдад тустай.</p>`,
      cta: { href: orderUrl, label: "Сэтгэгдэл үлдээх" },
    }),
    text: `Сайн байна уу, ${order.fullName}. ${no} захиалга тань хүргэгдлээ. Баярлалаа!\nСэтгэгдэл үлдээх: ${orderUrl}`,
  };
}

export function refundEmail(order: Pick<EmailOrder, "id" | "fullName">, amountMnt: number, orderUrl: string): EmailContent {
  const no = formatOrderNumber(order.id);
  return {
    subject: `${no} — ${formatMnt(amountMnt)} буцаалт бүртгэгдлээ`,
    html: layout({
      preheader: `${no}: ${formatMnt(amountMnt)} буцаалт`,
      heading: "Буцаалт бүртгэгдлээ",
      body: `<p style="margin:0 0 12px">Сайн байна уу, ${esc(order.fullName)}. ${esc(no)} захиалгын <strong>${esc(formatMnt(amountMnt))}</strong> буцаалтыг таны дансанд шилжүүлж бүртгэлээ.</p>
<p style="margin:0;color:${C.muted};font-size:13px">Банкнаас хамаарч мөнгө 1–3 ажлын өдөрт орно. И-баримт буцаалтын дүнгээр шинэчлэгдэнэ.</p>`,
      cta: { href: orderUrl, label: "Захиалгаа харах" },
    }),
    text: `Сайн байна уу, ${order.fullName}. ${no} захиалгын ${formatMnt(amountMnt)} буцаалтыг таны дансанд шилжүүлж бүртгэлээ.\nБанкнаас хамаарч 1–3 ажлын өдөрт орно.\n${orderUrl}`,
  };
}

/** Internal alert to ADMIN_ALERT_EMAIL. `code` is a machine code; no customer data in it. */
export function adminAlertEmail(code: string, message: string, adminUrl: string, orderId?: number | null): EmailContent {
  const subject = `[${STORE_NAME}] ${orderId ? `${formatOrderNumber(orderId)}: ` : ""}${code}`;
  return {
    subject,
    html: layout({
      preheader: message,
      heading: "Анхаарах асуудал",
      body: `<p style="margin:0 0 8px"><strong style="font-family:monospace">${esc(code)}</strong>${orderId ? ` · ${esc(formatOrderNumber(orderId))}` : ""}</p><p style="margin:0">${esc(message)}</p>`,
      cta: { href: adminUrl, label: "Админ хэсэгт нээх" },
    }),
    text: `${code}${orderId ? ` · ${formatOrderNumber(orderId)}` : ""}\n${message}\n${adminUrl}`,
  };
}

function shippingEta(method: string): string {
  if (method === "ub_express") return "өнөөдөртөө";
  if (method === "ub_standard") return "1–3 хоногт";
  if (method === "countryside") return "3–7 хоногт";
  return "";
}
