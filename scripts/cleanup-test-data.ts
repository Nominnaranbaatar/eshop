/**
 * Removes data left by automated tests on the dev database:
 *   users      e2e-…@example.com / it-…@example.com (sessions, carts, wishlists, reviews cascade)
 *   orders     placed with those emails (incl. users already deleted), with payments, events,
 *              refunds, receipts and mock invoices — their still-reserved stock is put back
 *   products   slugs starting with it- / e2e-
 *   events     orphan payment_events from the fake test gateway (FAKE-…)
 *   ai         AI credit rows / fingerprint event IDs of dev, e2e and it- visitors
 * Never touches seed data or real accounts. Dry run unless --yes. Refuses on production.
 */
import { Pool } from "@neondatabase/serverless";
import { existsSync } from "node:fs";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const TEST_EMAIL = String.raw`^(e2e|it)-[^@]*@example\.com$`;
const TEST_SLUG = "^(e2e|it)-";
const TEST_VISITOR = "^(dev|e2e|it)-";

async function main() {
  if (process.env.VERCEL_ENV === "production" || process.env.APP_ENV === "production") throw new Error("refusing to run against production");
  const apply = process.argv.includes("--yes");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL_UNPOOLED });
  const c = await pool.connect();
  try {
    await c.query("begin");
    const count = async (sql: string, args: unknown[] = []) => Number((await c.query(sql, args)).rows[0].n);

    const users = await count(`select count(*) n from neon_auth."user" where email ~ $1`, [TEST_EMAIL]);
    const orders = await count(`select count(*) n from orders where email ~ $1`, [TEST_EMAIL]);
    const products = await count(`select count(*) n from products where slug ~ $1`, [TEST_SLUG]);
    const orphanEvents = await count(`select count(*) n from payment_events where invoice_id like 'FAKE-%'`);
    const aiRows = await count(`select count(*) n from ai_usage where visitor_id ~ $1`, [TEST_VISITOR]);
    console.log({ users, orders, products, orphanEvents, aiRows, mode: apply ? "apply" : "dry-run" });

    if (apply) {
      const testOrders = `(select id from orders where email ~ $1)`;
      // Give back stock still held by test orders (cancelled ones were already restocked).
      const restocked = await c.query(
        `update product_variants v set stock = v.stock + x.q
         from (select variant_id, sum(qty - restocked_qty) q from order_items
               where order_id in ${testOrders} and variant_id is not null group by variant_id having sum(qty - restocked_qty) > 0) x
         where v.id = x.variant_id`,
        [TEST_EMAIL],
      );
      const reviewed = (
        await c.query(`select distinct product_id from reviews r join neon_auth."user" u on u.id = r.user_id where u.email ~ $1`, [TEST_EMAIL])
      ).rows.map((r) => Number(r.product_id));

      await c.query(`delete from refunds where order_id in ${testOrders}`, [TEST_EMAIL]);
      await c.query(`delete from ebarimt_receipts where order_id in ${testOrders}`, [TEST_EMAIL]);
      await c.query(
        `delete from mock_qpay_invoices where invoice_id in (select invoice_id from payments where order_id in ${testOrders} and invoice_id is not null)`,
        [TEST_EMAIL],
      );
      await c.query(`delete from payment_events where payment_id in (select id from payments where order_id in ${testOrders})`, [TEST_EMAIL]);
      await c.query(`delete from payment_events where invoice_id like 'FAKE-%'`);
      await c.query(`delete from payments where order_id in ${testOrders}`, [TEST_EMAIL]);
      await c.query(`delete from orders where email ~ $1`, [TEST_EMAIL]);
      await c.query(`delete from products where slug ~ $1`, [TEST_SLUG]);
      await c.query(`delete from neon_auth."user" where email ~ $1`, [TEST_EMAIL]);
      await c.query(`delete from ai_usage where visitor_id ~ $1`, [TEST_VISITOR]);
      await c.query(`delete from fingerprint_events where visitor_id ~ $1`, [TEST_VISITOR]);
      for (const id of reviewed) {
        await c.query(
          `update products p set rating_count = s.c, rating_avg = coalesce(s.a, 0)
           from (select count(*)::int c, round(avg(rating)::numeric, 2)::real a from reviews where product_id = $1) s where p.id = $1`,
          [id],
        );
      }
      console.log(`✓ removed; stock returned on ${restocked.rowCount} variants; ratings recomputed on ${reviewed.length} products`);
      await c.query("commit");
    } else {
      await c.query("rollback");
      console.log("Dry run. Re-run with --yes to delete.");
    }
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
