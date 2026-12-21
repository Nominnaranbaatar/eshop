import { pgSchema, text, uuid } from "drizzle-orm/pg-core";

/**
 * Read-only reference to the Neon Auth user table.
 * NOT exported from ./schema/index.ts, so drizzle-kit never creates or alters it.
 * Columns verified against the live table on 2026-12-18 (Better Auth based; camelCase columns
 * such as "emailVerified", "createdAt" also exist but are not needed here).
 */
export const neonAuth = pgSchema("neon_auth");

export const authUsers = neonAuth.table("user", {
  id: uuid("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  role: text("role"),
});
