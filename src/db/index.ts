import "server-only";
import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import { envSubset } from "@/lib/env";
import * as schema from "./schema";
import { authUsers } from "./neon-auth";

const fullSchema = { ...schema, authUsers };

function createDb() {
  // WebSocket Pool: required for interactive transactions (stock decrement, markPaid).
  const pool = new Pool({ connectionString: envSubset(["DATABASE_URL"]).DATABASE_URL });
  return drizzle({ client: pool, schema: fullSchema });
}

export type Db = ReturnType<typeof createDb>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const globalForDb = globalThis as unknown as { __maisonDb?: Db };

/** Lazily created so importing this module never needs env at build time. */
export function db(): Db {
  globalForDb.__maisonDb ??= createDb();
  return globalForDb.__maisonDb;
}

export { schema, authUsers };
