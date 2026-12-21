CREATE TABLE "fingerprint_events" (
	"event_id" text PRIMARY KEY NOT NULL,
	"visitor_id" text NOT NULL,
	"used_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "fingerprint_events_used_idx" ON "fingerprint_events" USING btree ("used_at");--> statement-breakpoint
ALTER TABLE "ai_usage" ADD CONSTRAINT "ai_usage_count_nonneg" CHECK ("ai_usage"."count" >= 0);