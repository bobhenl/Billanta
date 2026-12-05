-- Payout imports from creator platforms (src/payout-imports/, docs/payout-imports.md).
-- One row per payment of an uploaded export, keyed by the platform's own id,
-- so uploading the same or an overlapping export twice creates no second
-- draft. The rows link the drafts they went into; a self-billed income draft
-- (Tebex) is refused by POST /invoices/:id/issue through this link.
CREATE TABLE IF NOT EXISTS "payout_import_rows" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "platform" varchar(24) NOT NULL,
  "external_id" varchar(200) NOT NULL,
  "period" varchar(7) NOT NULL,
  "currency" varchar(3) NOT NULL,
  "invoice_id" uuid REFERENCES "invoices"("id") ON DELETE SET NULL,
  "expense_id" uuid REFERENCES "expenses"("id") ON DELETE SET NULL,
  "self_billed" boolean NOT NULL DEFAULT false,
  "had_documents" boolean NOT NULL DEFAULT true,
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "payout_import_rows_external_uniq" ON "payout_import_rows" ("tenant_id", "platform", "external_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payout_import_rows_invoice_idx" ON "payout_import_rows" ("invoice_id");
--> statement-breakpoint
ALTER TABLE "payout_import_rows" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "payout_import_rows" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "payout_import_rows";
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "payout_import_rows"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'faktur_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "payout_import_rows" TO faktur_app;
  END IF;
END $$;
