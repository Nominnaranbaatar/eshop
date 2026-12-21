/** Review rules (pure). */
import { z } from "zod";

/** Orders whose items may be reviewed: delivered (also when partly refunded afterwards). */
export const REVIEWABLE_ORDER_STATUSES = ["delivered", "partially_refunded"] as const;

export const reviewSchema = z.object({
  productId: z.number().int().positive(),
  rating: z.number().int().min(1, "rating").max(5, "rating"),
  title: z.string().trim().max(120, "title"),
  body: z.string().trim().min(10, "body").max(2_000, "body"),
});
export type ReviewInput = z.input<typeof reviewSchema>;

/** "Hannah Wilson" → "Hannah W."; "Бат-Эрдэнэ Болд" → "Бат-Эрдэнэ Б."; one word stays as is. */
export function displayName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "Үйлчлүүлэгч";
  const first = parts[0]!;
  if (parts.length === 1) return first.slice(0, 40);
  const initial = Array.from(parts[parts.length - 1]!)[0]!.toLocaleUpperCase("mn-MN");
  return `${first.slice(0, 40)} ${initial}.`;
}
