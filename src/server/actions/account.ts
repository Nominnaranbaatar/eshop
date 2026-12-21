"use server";

import { refresh, updateTag } from "next/cache";
import { z } from "zod";
import { auth } from "@/lib/auth/server";
import { getSessionUser } from "@/lib/auth/session";
import { mn } from "@/lib/i18n/mn";
import { reviewSchema } from "@/lib/reviews";
import { deleteAccount } from "@/server/account";
import { deleteReview, ReviewError, upsertReview } from "@/server/reviews";

type Result = { ok: true } | { ok: false; error: string; fieldErrors?: Record<string, string> };
const e = mn.product.review.errors;

export async function saveReviewAction(input: unknown): Promise<Result> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: mn.product.review.signIn };
  const p = reviewSchema.safeParse(input);
  if (!p.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of p.error.issues) fieldErrors[String(i.path[0])] ??= (e as Record<string, string>)[i.message] ?? e.generic;
    return { ok: false, error: Object.values(fieldErrors)[0] ?? e.generic, fieldErrors };
  }
  try {
    await upsertReview({ id: user.id, name: user.name || user.email.split("@")[0]! }, p.data);
  } catch (err) {
    if (err instanceof ReviewError) return { ok: false, error: e[err.code] };
    console.error("[review] save failed", err instanceof Error ? err.message : "unknown");
    return { ok: false, error: e.generic };
  }
  updateTag("products"); // ratings + review list are cached under the catalog tag
  return { ok: true };
}

export async function deleteReviewAction(input: { productId: number }): Promise<Result> {
  const user = await getSessionUser();
  const p = z.object({ productId: z.number().int().positive() }).safeParse(input);
  if (!user || !p.success) return { ok: false, error: e.generic };
  await deleteReview(user.id, p.data.productId);
  updateTag("products");
  return { ok: true };
}

/** The user retypes their email to confirm. Signs out first (clears the session cookies), then deletes. */
export async function deleteAccountAction(input: { confirmEmail: string }): Promise<Result> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: mn.account.danger.failed };
  const typed = z.object({ confirmEmail: z.string().trim().max(320) }).safeParse(input);
  if (!typed.success || typed.data.confirmEmail.toLowerCase() !== user.email.toLowerCase()) {
    return { ok: false, error: mn.account.danger.mismatch };
  }
  try {
    await auth().signOut();
  } catch {
    // Even if Neon Auth is unreachable, deleting the user row also removes its sessions (cascade).
  }
  try {
    const { productIds } = await deleteAccount(user.id);
    if (productIds.length) updateTag("products");
  } catch (err) {
    console.error("[account] delete failed", err instanceof Error ? err.message : "unknown");
    return { ok: false, error: mn.account.danger.failed };
  }
  refresh();
  return { ok: true };
}
