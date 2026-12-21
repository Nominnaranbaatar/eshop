import "server-only";
import { cache } from "react";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { db } from "@/db";
import { authUsers } from "@/db/neon-auth";
import { auth } from "./server";
import { signInUrl } from "./safe-next";

/**
 * Data Access Layer for identity. Every page, server action and route handler
 * calls one of these itself — layouts and proxy.ts are never the authorization.
 */

export type SessionUser = { id: string; email: string; name: string };

/** Current user from the Neon Auth session, or null. Deduped per request. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  // Read request data first: marks the caller dynamic before any env/network access,
  // so prerendering stops here instead of needing auth secrets at build time.
  await cookies();
  // Also skip runtime prefetch prerenders (Partial Prefetching): the session fetch would be
  // aborted there and neon-auth logs every abort as an error. Session UI renders per request.
  await connection();
  const { data } = await auth().getSession();
  const user = data?.user;
  if (!user?.id) return null;
  return { id: user.id, email: user.email, name: user.name ?? "" };
});

/**
 * Role is read from neon_auth.user (authoritative), not from the cached session cookie,
 * so revoking admin takes effect immediately.
 */
export const getUserRole = cache(async (userId: string): Promise<string | null> => {
  const [row] = await db().select({ role: authUsers.role }).from(authUsers).where(eq(authUsers.id, userId)).limit(1);
  return row?.role ?? null;
});

export async function isAdmin(userId: string): Promise<boolean> {
  const role = await getUserRole(userId);
  return (role ?? "").split(",").map((r) => r.trim()).includes("admin");
}

/** Pages / server actions: redirect to sign-in with ?next= when signed out. */
export async function requireUser(nextPath = "/account"): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect(signInUrl(nextPath));
  return user;
}

/** Pages / server actions: signed-out → sign-in; non-admin → 404 (don't reveal admin exists). */
export async function requireAdmin(nextPath = "/admin"): Promise<SessionUser> {
  const user = await requireUser(nextPath);
  if (!(await isAdmin(user.id))) notFound();
  return user;
}

/** Route handlers: no redirects; caller maps null to 401/403. */
export async function getApiUser(): Promise<SessionUser | null> {
  return getSessionUser();
}

export async function getApiAdmin(): Promise<SessionUser | null> {
  const user = await getSessionUser();
  if (!user || !(await isAdmin(user.id))) return null;
  return user;
}
