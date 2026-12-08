-- Double-entry accounting, phase 1 (src/accounting/, docs/accounting/double-entry.md).
--
--   * ledger_settings: the per-company feature flag (enabled_at, off when null
--     or missing) and the period lock (locked_through). The lock only moves
--     forward; a closed month is never reopened from the app.
--   * ledger_accounts: účtový rozvrh. Seeded from the směrná účtová osnova when
--     the company turns accounting on; the company adds its own analytics.
--   * journal_entries / journal_lines: the deník. Derived from issued invoices,
--     expenses and bank matches, one live entry per source (partial unique
--     index), so a re-run posts nothing twice. Append-only: a correction is a
--     storno entry plus a new one. The only update the app may make is
--     linking an entry to its storno (reversed_by_entry_id, NULL -> id once).
--
-- Every entry balances (sum of D = sum of C), checked by a deferred
-- constraint trigger, so lines can be inserted one by one inside a transaction.
-- Nothing may be posted on or before locked_through.
--
-- All four tables are tenant scoped with RLS like every other tenant table.
CREATE TABLE IF NOT EXISTS "ledger_settings" (
  "tenant_id" uuid PRIMARY KEY REFERENCES "tenants"("id") ON DELETE RESTRICT,
  "enabled_at" timestamp with time zone,
  "enabled_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "locked_through" date,
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ledger_accounts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE RESTRICT,
  "code" varchar(16) NOT NULL,
  "synthetic" char(3) NOT NULL,
  "name" text NOT NULL,
  "kind" char(1) NOT NULL,
  "is_system" boolean NOT NULL DEFAULT false,
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ledger_accounts_tenant_code_unique" ON "ledger_accounts" ("tenant_id", "code");
--> statement-breakpoint
ALTER TABLE "ledger_accounts" DROP CONSTRAINT IF EXISTS "ledger_accounts_code_check";
--> statement-breakpoint
-- "221" or "221.001": three digits, then an optional analytic part.
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_accounts_code_check"
  CHECK ("code" ~ '^[0-9]{3}(\.[0-9A-Za-z]{1,12})?$' AND left("code", 3) = "synthetic");
--> statement-breakpoint
ALTER TABLE "ledger_accounts" DROP CONSTRAINT IF EXISTS "ledger_accounts_kind_check";
--> statement-breakpoint
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_accounts_kind_check" CHECK ("kind" IN ('A', 'P', 'N', 'V', 'Z', 'U'));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "journal_entries" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE RESTRICT,
  "number" integer NOT NULL,
  "entry_date" date NOT NULL,
  "period" integer NOT NULL,
  "description" text NOT NULL,
  "document_ref" text,
  "source_type" varchar(24) NOT NULL,
  "source_id" uuid NOT NULL,
  "fingerprint" varchar(64) NOT NULL,
  "reverses_entry_id" uuid REFERENCES "journal_entries"("id") ON DELETE RESTRICT,
  "reversed_by_entry_id" uuid REFERENCES "journal_entries"("id") ON DELETE RESTRICT,
  "created_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "journal_entries_tenant_number_unique" ON "journal_entries" ("tenant_id", "number");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "journal_entries_active_source_unique" ON "journal_entries" ("tenant_id", "source_type", "source_id")
  WHERE "reverses_entry_id" IS NULL AND "reversed_by_entry_id" IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "journal_entries_reverses_unique" ON "journal_entries" ("reverses_entry_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "journal_entries_tenant_date_idx" ON "journal_entries" ("tenant_id", "entry_date");
--> statement-breakpoint
ALTER TABLE "journal_entries" DROP CONSTRAINT IF EXISTS "journal_entries_shape_check";
--> statement-breakpoint
-- A storno is never reversed itself, and the period is the entry's own month.
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_shape_check" CHECK (
  NOT ("reverses_entry_id" IS NOT NULL AND "reversed_by_entry_id" IS NOT NULL)
  AND "period" = extract(year FROM "entry_date")::int * 100 + extract(month FROM "entry_date")::int
  AND "source_type" IN ('invoice', 'expense', 'bank_transaction', 'cash_payment')
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "journal_lines" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE RESTRICT,
  "entry_id" uuid NOT NULL REFERENCES "journal_entries"("id") ON DELETE RESTRICT,
  "account_id" uuid NOT NULL REFERENCES "ledger_accounts"("id") ON DELETE RESTRICT,
  "side" char(1) NOT NULL,
  "amount" numeric(16, 2) NOT NULL,
  "currency" char(3),
  "foreign_amount" numeric(16, 2),
  "rate" numeric(20, 10),
  "sort_order" integer NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "journal_lines_entry_idx" ON "journal_lines" ("entry_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "journal_lines_tenant_account_idx" ON "journal_lines" ("tenant_id", "account_id");
--> statement-breakpoint
ALTER TABLE "journal_lines" DROP CONSTRAINT IF EXISTS "journal_lines_shape_check";
--> statement-breakpoint
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_shape_check" CHECK (
  "side" IN ('D', 'C')
  AND "amount" <> 0
  AND (("currency" IS NULL AND "foreign_amount" IS NULL AND "rate" IS NULL)
    OR ("currency" IS NOT NULL AND "foreign_amount" IS NOT NULL AND "rate" IS NOT NULL))
);
--> statement-breakpoint
-- Every entry balances and has at least two lines. Deferred to the end of the
-- transaction (the service also sets it IMMEDIATE once a run has posted).
CREATE OR REPLACE FUNCTION journal_entry_assert_balanced() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_entry uuid := CASE WHEN TG_TABLE_NAME = 'journal_entries' THEN NEW.id ELSE NEW.entry_id END;
  v_diff numeric;
  v_lines int;
BEGIN
  SELECT coalesce(sum(CASE WHEN side = 'D' THEN amount ELSE -amount END), 0), count(*)
    INTO v_diff, v_lines
    FROM journal_lines WHERE entry_id = v_entry;
  IF v_lines < 2 OR v_diff <> 0 THEN
    RAISE EXCEPTION 'journal_entry_unbalanced' USING ERRCODE = 'check_violation',
      DETAIL = format('entry %s: %s lines, debit minus credit %s', v_entry, v_lines, v_diff);
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS journal_entries_balanced ON "journal_entries";
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER journal_entries_balanced AFTER INSERT ON "journal_entries"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION journal_entry_assert_balanced();
--> statement-breakpoint
DROP TRIGGER IF EXISTS journal_lines_balanced ON "journal_lines";
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER journal_lines_balanced AFTER INSERT ON "journal_lines"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION journal_entry_assert_balanced();
--> statement-breakpoint
-- Nothing is posted into a locked period, neither a new entry nor a line added
-- to an old one. The setting row is read under the same RLS as the entry.
CREATE OR REPLACE FUNCTION journal_assert_open_period() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_date date;
  v_locked date;
BEGIN
  IF TG_TABLE_NAME = 'journal_entries' THEN
    v_date := NEW.entry_date;
  ELSE
    SELECT entry_date INTO v_date FROM journal_entries WHERE id = NEW.entry_id;
  END IF;
  SELECT locked_through INTO v_locked FROM ledger_settings WHERE tenant_id = NEW.tenant_id;
  IF v_locked IS NOT NULL AND v_date <= v_locked THEN
    RAISE EXCEPTION 'period_locked' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS journal_entries_open_period ON "journal_entries";
--> statement-breakpoint
CREATE TRIGGER journal_entries_open_period BEFORE INSERT ON "journal_entries"
  FOR EACH ROW EXECUTE FUNCTION journal_assert_open_period();
--> statement-breakpoint
DROP TRIGGER IF EXISTS journal_lines_open_period ON "journal_lines";
--> statement-breakpoint
CREATE TRIGGER journal_lines_open_period BEFORE INSERT ON "journal_lines"
  FOR EACH ROW EXECUTE FUNCTION journal_assert_open_period();
--> statement-breakpoint
-- The one allowed change to an entry: linking it to its storno, once.
CREATE OR REPLACE FUNCTION journal_entries_guard_update() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.reversed_by_entry_id IS NOT NULL OR NEW.reversed_by_entry_id IS NULL
     OR (to_jsonb(NEW) - 'reversed_by_entry_id') IS DISTINCT FROM (to_jsonb(OLD) - 'reversed_by_entry_id') THEN
    RAISE EXCEPTION 'journal_entry_immutable' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS journal_entries_guard_update ON "journal_entries";
--> statement-breakpoint
CREATE TRIGGER journal_entries_guard_update BEFORE UPDATE ON "journal_entries"
  FOR EACH ROW EXECUTE FUNCTION journal_entries_guard_update();
--> statement-breakpoint
-- The lock only moves forward.
CREATE OR REPLACE FUNCTION ledger_settings_guard_lock() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.locked_through IS NOT NULL AND (NEW.locked_through IS NULL OR NEW.locked_through < OLD.locked_through) THEN
    RAISE EXCEPTION 'period_lock_backwards' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS ledger_settings_guard_lock ON "ledger_settings";
--> statement-breakpoint
CREATE TRIGGER ledger_settings_guard_lock BEFORE UPDATE ON "ledger_settings"
  FOR EACH ROW EXECUTE FUNCTION ledger_settings_guard_lock();
--> statement-breakpoint
ALTER TABLE "ledger_settings" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ledger_settings" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "ledger_settings";
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "ledger_settings"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
--> statement-breakpoint
ALTER TABLE "ledger_accounts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ledger_accounts" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "ledger_accounts";
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "ledger_accounts"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
--> statement-breakpoint
ALTER TABLE "journal_entries" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "journal_entries" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "journal_entries";
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "journal_entries"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
--> statement-breakpoint
ALTER TABLE "journal_lines" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "journal_lines" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "journal_lines";
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "journal_lines"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'faktur_app') THEN
    GRANT SELECT, INSERT, UPDATE ON "ledger_settings", "ledger_accounts" TO faktur_app;
    REVOKE DELETE ON "ledger_settings", "ledger_accounts" FROM faktur_app;
    GRANT SELECT, INSERT ON "journal_entries", "journal_lines" TO faktur_app;
    REVOKE UPDATE, DELETE ON "journal_entries", "journal_lines" FROM faktur_app;
    GRANT UPDATE ("reversed_by_entry_id") ON "journal_entries" TO faktur_app;
  END IF;
END $$;
