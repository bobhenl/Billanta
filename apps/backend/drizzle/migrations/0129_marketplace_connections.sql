-- Marketplace connectors (src/marketplaces/): paid orders from Allegro,
-- Kaufland and eMAG become invoice drafts, or are issued when the owner turned
-- auto-issue on for that connection. One marketplace_orders row per order,
-- unique per (tenant, marketplace, order id), so a retried or overlapping
-- sync can never invoice the same order twice.
ALTER TYPE "invoice_source" ADD VALUE IF NOT EXISTS 'marketplace';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "marketplace_connections" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "marketplace" text NOT NULL,
  "label" text,
  "sandbox" boolean NOT NULL DEFAULT false,
  "region" varchar(8),
  "status" text NOT NULL DEFAULT 'pending',
  "credentials_encrypted" text,
  "auth_state" text,
  "external_account_id" text,
  "cursor" text,
  "enabled" boolean NOT NULL DEFAULT true,
  "auto_issue" boolean NOT NULL DEFAULT false,
  "auto_issue_daily_cap" integer NOT NULL DEFAULT 20,
  "auto_issue_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "oss_enabled" boolean NOT NULL DEFAULT false,
  "last_synced_at" timestamp with time zone,
  "last_error" text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "marketplace_connections" DROP CONSTRAINT IF EXISTS "marketplace_connections_marketplace_check";
--> statement-breakpoint
ALTER TABLE "marketplace_connections" ADD CONSTRAINT "marketplace_connections_marketplace_check" CHECK ("marketplace" IN ('allegro', 'kaufland', 'emag'));
--> statement-breakpoint
ALTER TABLE "marketplace_connections" DROP CONSTRAINT IF EXISTS "marketplace_connections_status_check";
--> statement-breakpoint
ALTER TABLE "marketplace_connections" ADD CONSTRAINT "marketplace_connections_status_check" CHECK ("status" IN ('pending', 'active', 'error'));
--> statement-breakpoint
ALTER TABLE "marketplace_connections" DROP CONSTRAINT IF EXISTS "marketplace_connections_cap_check";
--> statement-breakpoint
ALTER TABLE "marketplace_connections" ADD CONSTRAINT "marketplace_connections_cap_check" CHECK ("auto_issue_daily_cap" BETWEEN 1 AND 500);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "marketplace_connections_tenant_idx" ON "marketplace_connections" ("tenant_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "marketplace_connections_auth_state_uniq" ON "marketplace_connections" ("auth_state") WHERE "auth_state" IS NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "marketplace_orders" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "connection_id" uuid REFERENCES "marketplace_connections"("id") ON DELETE SET NULL,
  "marketplace" text NOT NULL,
  "external_order_id" varchar(64) NOT NULL,
  "invoice_id" uuid REFERENCES "invoices"("id") ON DELETE SET NULL,
  "outcome" text NOT NULL,
  "review_reasons" text[] NOT NULL DEFAULT '{}'::text[],
  "auto_issue_note" text,
  "upload_status" text NOT NULL DEFAULT 'not_needed',
  "upload_error" text,
  "external_document_id" text,
  "uploaded_at" timestamp with time zone,
  "order_total" numeric(14, 2),
  "currency" varchar(3),
  "ordered_at" timestamp with time zone,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "marketplace_orders" DROP CONSTRAINT IF EXISTS "marketplace_orders_outcome_check";
--> statement-breakpoint
ALTER TABLE "marketplace_orders" ADD CONSTRAINT "marketplace_orders_outcome_check" CHECK ("outcome" IN ('drafted', 'issued', 'skipped', 'failed'));
--> statement-breakpoint
ALTER TABLE "marketplace_orders" DROP CONSTRAINT IF EXISTS "marketplace_orders_upload_status_check";
--> statement-breakpoint
ALTER TABLE "marketplace_orders" ADD CONSTRAINT "marketplace_orders_upload_status_check" CHECK ("upload_status" IN ('not_needed', 'pending', 'uploaded', 'failed', 'unsupported'));
--> statement-breakpoint
-- The idempotency key: a sync claims an order by inserting this row first.
CREATE UNIQUE INDEX IF NOT EXISTS "marketplace_orders_order_unique" ON "marketplace_orders" ("tenant_id", "marketplace", "external_order_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "marketplace_orders_invoice_idx" ON "marketplace_orders" ("invoice_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "marketplace_orders_upload_idx" ON "marketplace_orders" ("tenant_id") WHERE "upload_status" = 'pending';
--> statement-breakpoint
ALTER TABLE "marketplace_connections" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "marketplace_connections" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "marketplace_connections";
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "marketplace_connections"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
--> statement-breakpoint
ALTER TABLE "marketplace_orders" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "marketplace_orders" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "marketplace_orders";
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "marketplace_orders"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'faktur_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "marketplace_connections" TO faktur_app;
    GRANT SELECT, INSERT, UPDATE ON "marketplace_orders" TO faktur_app;
    REVOKE DELETE ON "marketplace_orders" FROM faktur_app;
  END IF;
END $$;
--> statement-breakpoint
-- MarketplaceSyncCron opens a tenant transaction only for companies with an
-- enabled, connected marketplace (syncs and pending uploads both need one).
-- Same shape as
-- list_tenant_ids(): ids only, demo companies left out.
CREATE OR REPLACE FUNCTION list_marketplace_tenant_ids()
RETURNS SETOF uuid
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT DISTINCT c.tenant_id FROM marketplace_connections c JOIN tenants t ON t.id = c.tenant_id
  WHERE c.enabled AND c.status = 'active' AND NOT t.is_demo;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION list_marketplace_tenant_ids() FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'faktur_app') THEN
    GRANT EXECUTE ON FUNCTION list_marketplace_tenant_ids() TO faktur_app;
  END IF;
END $$;
