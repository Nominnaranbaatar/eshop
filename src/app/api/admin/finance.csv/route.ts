import { getApiAdmin } from "@/lib/auth/session";
import { toCsv } from "@/lib/csv";
import { formatDateTime, formatOrderNumber } from "@/lib/format";
import { financeRows } from "@/server/admin/queries";

/** Admin only. ?from=YYYY-MM-DD&to=YYYY-MM-DD (inclusive, Ulaanbaatar days, ≤ 366 days). */
export async function GET(request: Request) {
  const admin = await getApiAdmin();
  if (!admin) return new Response("Forbidden", { status: 403 });

  const url = new URL(request.url);
  const from = url.searchParams.get("from") ?? "";
  const to = url.searchParams.get("to") ?? "";
  const valid = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));
  if (!valid(from) || !valid(to)) return new Response("from/to must be YYYY-MM-DD", { status: 400 });
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
  if (days < 0 || days > 366) return new Response("range must be 0–366 days", { status: 400 });

  const rows = await financeRows(from, to);
  const csv = toCsv(
    ["Төрөл", "Огноо (UB)", "Захиалга", "Имэйл", "Дүн ₮", "Үүнд НӨАТ ₮", "QPay invoice", "Банкны гүйлгээ", "И-баримт ДДТД", "Тайлбар"],
    rows.map((r) => [
      r.kind === "sale" ? "Борлуулалт" : "Буцаалт",
      formatDateTime(r.date),
      formatOrderNumber(r.orderId),
      r.email,
      r.amountMnt,
      r.vatMnt,
      r.invoiceId,
      r.bankReference,
      r.ebarimtDdtd,
      r.note,
    ]),
  );
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="maison-finance-${from}_${to}.csv"`,
      "cache-control": "no-store",
    },
  });
}
