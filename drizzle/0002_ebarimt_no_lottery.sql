CREATE UNIQUE INDEX "ebarimt_receipts_one_current_uq" ON "ebarimt_receipts" USING btree ("order_id") WHERE "ebarimt_receipts"."is_current";--> statement-breakpoint
ALTER TABLE "ebarimt_receipts" DROP COLUMN "lottery";--> statement-breakpoint
ALTER TABLE "ebarimt_receipts" DROP COLUMN "qr_data";