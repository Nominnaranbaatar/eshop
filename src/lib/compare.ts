/** Compare list kept in a cookie as "12.5.3" (pure helpers). */

export const COMPARE_MAX = 4;

export function parseCompareCookie(value: string | undefined): number[] {
  if (!value || value.length > 64) return [];
  const ids = value
    .split(".")
    .filter((p) => /^\d{1,9}$/.test(p))
    .map(Number)
    .filter((n) => n > 0);
  return [...new Set(ids)].slice(0, COMPARE_MAX);
}

export function serializeCompare(ids: number[]): string {
  return ids.join(".");
}

export type CompareToggle = { ids: number[]; result: "added" | "removed" | "full" };

export function toggleCompare(ids: number[], productId: number): CompareToggle {
  if (ids.includes(productId)) return { ids: ids.filter((id) => id !== productId), result: "removed" };
  if (ids.length >= COMPARE_MAX) return { ids, result: "full" };
  return { ids: [...ids, productId], result: "added" };
}
