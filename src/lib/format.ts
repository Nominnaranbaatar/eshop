/** 129000 → "129,000₮" */
export function formatMnt(amount: number): string {
  return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(amount)}₮`;
}

const dateParts = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Ulaanbaatar",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Date → "2026.12.18" in Ulaanbaatar time. */
export function formatDate(date: Date | string): string {
  return dateParts.format(new Date(date)).replaceAll("-", ".");
}

const timeParts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ulaanbaatar", hour: "2-digit", minute: "2-digit", hour12: false });

/** Date → "2026.12.18 14:05" in Ulaanbaatar time. */
export function formatDateTime(date: Date | string): string {
  return `${formatDate(date)} ${timeParts.format(new Date(date))}`;
}

/** "Walnut" → "Хушга" when known; data stays in English, the UI is Mongolian. */
export function colorLabel(name: string | null | undefined, dict: Record<string, string>): string {
  if (!name) return "";
  return dict[name] ?? name;
}

/** 1001 → "ORD-1001" */
export function formatOrderNumber(id: number): string {
  return `ORD-${id}`;
}
