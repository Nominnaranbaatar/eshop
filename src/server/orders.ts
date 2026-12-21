import "server-only";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";

/** Accepts "1001" or "ORD-1001". */
export const orderNumberSchema = z
  .string()
  .trim()
  .regex(/^(ORD-)?\d{1,10}$/i)
  .transform((s) => Number(s.replace(/^ORD-/i, "")))
  .pipe(z.number().int().min(1).max(2_147_483_647));

export function parseOrderNumber(raw: string): number | null {
  const r = orderNumberSchema.safeParse(raw);
  return r.success ? r.data : null;
}

/**
 * Ownership-scoped read: returns null both for "missing" and "someone else's",
 * so callers render the same 404 and existence never leaks.
 */
export async function getOrderForUser(orderId: number, userId: string) {
  const [order] = await db()
    .select()
    .from(schema.orders)
    .where(and(eq(schema.orders.id, orderId), eq(schema.orders.userId, userId)))
    .limit(1);
  return order ?? null;
}
