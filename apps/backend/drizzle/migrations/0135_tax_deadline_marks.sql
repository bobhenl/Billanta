-- Done marks and muted kinds for the tax-deadline reminder (dashboard card,
-- weekly digest, calendar feed).
--
--   * tax_deadline_marks: one row per occurrence the company marked as paid
--     or filed, keyed by the deadline kind and its due day as shown (moved
--     past weekends and holidays; cz-compliance `taxDeadlineKey`). The card
--     and the digest stop listing it; undo deletes the row.
--   * tax_deadline_mutes: kinds the company does not want reminded at all,
--     e.g. insurance advances paid by a standing order. Unmute deletes the row.
--
-- Both are per company (one OSVČ pays one advance, whoever clicks), tenant
-- scoped with RLS like every other tenant table. The app only inserts and
-- deletes (see app-role-grants.sql).
CREATE TABLE IF NOT EXISTS "tax_deadline_marks" (
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "kind" varchar(32) NOT NULL,
  "due_date" date NOT NULL,
  "done_at" timestamp with time zone NOT NULL DEFAULT now(),
  "done_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  PRIMARY KEY ("tenant_id", "kind", "due_date")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "tax_deadline_mutes" (
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "kind" varchar(32) NOT NULL,
  "muted_at" timestamp with time zone NOT NULL DEFAULT now(),
  "muted_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  PRIMARY KEY ("tenant_id", "kind")
);
--> statement-breakpoint
ALTER TABLE "tax_deadline_marks" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "tax_deadline_marks" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "tax_deadline_marks";
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "tax_deadline_marks"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
--> statement-breakpoint
ALTER TABLE "tax_deadline_mutes" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "tax_deadline_mutes" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "tax_deadline_mutes";
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "tax_deadline_mutes"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'faktur_app') THEN
    GRANT SELECT, INSERT, DELETE ON "tax_deadline_marks", "tax_deadline_mutes" TO faktur_app;
    REVOKE UPDATE ON "tax_deadline_marks", "tax_deadline_mutes" FROM faktur_app;
  END IF;
END $$;
