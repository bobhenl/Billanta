-- Pay-as-you-go add-ons next to the plans (PACKS and RECURRING_ADDONS in
-- src/billing/plans.ts).
--
--   * tenant_packs: prepaid packs (10 documents, 50 AI credits, ...). Spent
--     after the plan's monthly allowance, oldest first. `reference` (Stripe
--     Checkout session or proforma id) is unique, so a repeated webhook or a
--     double "paid" click credits once. The app inserts and moves `used`
--     only; it can neither hand units back by editing `units` nor delete.
--   * tenant_addons: recurring add-ons (extra users, net-income partners,
--     company slots). A card row mirrors a Stripe subscription item, a
--     transfer row is one paid proforma with its own dates.
--   * platform_proformas can now also bill a pack or an add-on (`kind`,
--     `item`, `quantity`, `units`), and mark_platform_proforma_paid credits
--     them when the transfer arrives, the same way it extends a plan.
--   * owned_company_slots: company-slot add-ons across every company a user
--     owns, for the "companies per account" cap (me.service.ts), which is
--     checked before any tenant is selected.
CREATE TABLE IF NOT EXISTS "tenant_packs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "pack" varchar(32) NOT NULL,
  "units" integer NOT NULL,
  "used" integer DEFAULT 0 NOT NULL,
  "source" varchar(10) NOT NULL,
  "reference" varchar(120) NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tenant_packs" DROP CONSTRAINT IF EXISTS "tenant_packs_used_check";
--> statement-breakpoint
ALTER TABLE "tenant_packs" ADD CONSTRAINT "tenant_packs_used_check" CHECK ("units" > 0 AND "used" >= 0 AND "used" <= "units");
--> statement-breakpoint
ALTER TABLE "tenant_packs" DROP CONSTRAINT IF EXISTS "tenant_packs_source_check";
--> statement-breakpoint
ALTER TABLE "tenant_packs" ADD CONSTRAINT "tenant_packs_source_check" CHECK ("source" IN ('card', 'transfer', 'admin'));
--> statement-breakpoint
ALTER TABLE "tenant_packs" DROP CONSTRAINT IF EXISTS "tenant_packs_pack_check";
--> statement-breakpoint
ALTER TABLE "tenant_packs" ADD CONSTRAINT "tenant_packs_pack_check" CHECK ("pack" IN ('documents', 'ai_credits', 'api_requests', 'vat_filings', 'accounting_export'));
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "tenant_packs_reference_unique" ON "tenant_packs" ("reference");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tenant_packs_tenant_idx" ON "tenant_packs" ("tenant_id", "pack", "created_at");
--> statement-breakpoint
ALTER TABLE "tenant_packs" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "tenant_packs" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "tenant_packs";
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "tenant_packs"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "tenant_addons" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "addon" varchar(32) NOT NULL,
  "quantity" integer NOT NULL,
  "source" varchar(10) NOT NULL,
  "stripe_item_id" varchar(64),
  "reference" varchar(120),
  "active_from" date NOT NULL,
  "active_until" date,
  "ended_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tenant_addons" DROP CONSTRAINT IF EXISTS "tenant_addons_quantity_check";
--> statement-breakpoint
ALTER TABLE "tenant_addons" ADD CONSTRAINT "tenant_addons_quantity_check" CHECK ("quantity" >= 0 AND "quantity" <= 50);
--> statement-breakpoint
ALTER TABLE "tenant_addons" DROP CONSTRAINT IF EXISTS "tenant_addons_source_check";
--> statement-breakpoint
-- A card row is tied to its Stripe item; a transfer row has an end date.
ALTER TABLE "tenant_addons" ADD CONSTRAINT "tenant_addons_source_check" CHECK (
  ("source" = 'card' AND "stripe_item_id" IS NOT NULL)
  OR ("source" = 'transfer' AND "active_until" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "tenant_addons" DROP CONSTRAINT IF EXISTS "tenant_addons_addon_check";
--> statement-breakpoint
ALTER TABLE "tenant_addons" ADD CONSTRAINT "tenant_addons_addon_check" CHECK ("addon" IN ('extra_user', 'extra_partner', 'company_slots'));
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "tenant_addons_stripe_item_unique" ON "tenant_addons" ("stripe_item_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "tenant_addons_reference_unique" ON "tenant_addons" ("reference");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tenant_addons_tenant_idx" ON "tenant_addons" ("tenant_id", "addon");
--> statement-breakpoint
ALTER TABLE "tenant_addons" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "tenant_addons" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "tenant_addons";
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "tenant_addons"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
--> statement-breakpoint
ALTER TABLE "platform_proformas" ADD COLUMN IF NOT EXISTS "kind" varchar(8) DEFAULT 'plan' NOT NULL;
--> statement-breakpoint
ALTER TABLE "platform_proformas" ADD COLUMN IF NOT EXISTS "item" varchar(32);
--> statement-breakpoint
ALTER TABLE "platform_proformas" ADD COLUMN IF NOT EXISTS "quantity" integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
ALTER TABLE "platform_proformas" ADD COLUMN IF NOT EXISTS "units" integer;
--> statement-breakpoint
ALTER TABLE "platform_proformas" ALTER COLUMN "plan" DROP NOT NULL;
--> statement-breakpoint
-- The column checks of 0051 knew only plans; one check per kind replaces them.
ALTER TABLE "platform_proformas" DROP CONSTRAINT IF EXISTS "platform_proformas_plan_check";
--> statement-breakpoint
ALTER TABLE "platform_proformas" DROP CONSTRAINT IF EXISTS "platform_proformas_months_check";
--> statement-breakpoint
ALTER TABLE "platform_proformas" DROP CONSTRAINT IF EXISTS "platform_proformas_kind_check";
--> statement-breakpoint
ALTER TABLE "platform_proformas" ADD CONSTRAINT "platform_proformas_kind_check" CHECK (
  ("kind" = 'plan' AND "plan" IN ('start', 'plus', 'business') AND "item" IS NULL AND "months" IN (1, 12))
  OR ("kind" = 'pack' AND "plan" IS NULL AND "item" IS NOT NULL AND "months" = 0 AND "units" > 0)
  OR ("kind" = 'addon' AND "plan" IS NULL AND "item" IS NOT NULL AND "months" IN (1, 12))
);
--> statement-breakpoint
ALTER TABLE "platform_proformas" DROP CONSTRAINT IF EXISTS "platform_proformas_quantity_check";
--> statement-breakpoint
ALTER TABLE "platform_proformas" ADD CONSTRAINT "platform_proformas_quantity_check" CHECK ("quantity" BETWEEN 1 AND 50);
--> statement-breakpoint
DROP FUNCTION IF EXISTS list_platform_proformas(text);
--> statement-breakpoint
CREATE FUNCTION list_platform_proformas(p_status text)
RETURNS TABLE (
  id uuid, tenant_id uuid, company_name text, ico varchar, number varchar, variable_symbol varchar,
  kind varchar, plan varchar, item varchar, quantity integer, months integer, currency varchar, total_minor integer, status varchar,
  due_date date, created_at timestamptz, paid_at timestamptz, paid_by text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id, p.tenant_id, t.company_name, t.ico, p.number, p.variable_symbol,
         p.kind, p.plan, p.item, p.quantity, p.months, p.currency, p.total_minor, p.status,
         p.due_date, p.created_at, p.paid_at, p.paid_by
  FROM platform_proformas p
  JOIN tenants t ON t.id = p.tenant_id
  WHERE p_status IS NULL OR p.status = p_status
  ORDER BY p.created_at DESC
  LIMIT 500
$$;
--> statement-breakpoint
-- The money for proforma p_id arrived. A plan period extends the prepaid
-- plan as before; a pack is credited as one tenant_packs row; an add-on
-- runs for `months` from today, or from the day after the same add-on's
-- last paid day when one is still running. result: 'paid', 'not_found' or
-- 'not_pending', so a double click never credits twice.
DROP FUNCTION IF EXISTS mark_platform_proforma_paid(uuid, text);
--> statement-breakpoint
CREATE FUNCTION mark_platform_proforma_paid(p_id uuid, p_admin text)
RETURNS TABLE (result text, tenant_id uuid, kind varchar, plan varchar, item varchar, prepaid_until date)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p platform_proformas%ROWTYPE;
  v_plan varchar;
  v_until date;
  v_from date;
  v_last date;
BEGIN
  SELECT * INTO p FROM platform_proformas WHERE platform_proformas.id = p_id FOR UPDATE;
  IF p.id IS NULL THEN
    result := 'not_found';
    RETURN NEXT;
    RETURN;
  END IF;
  IF p.status <> 'pending' THEN
    result := 'not_pending';
    tenant_id := p.tenant_id;
    RETURN NEXT;
    RETURN;
  END IF;
  -- The tenant row is locked for every kind, so two proformas of one company paid at once queue up.
  SELECT t.prepaid_plan, t.prepaid_until INTO v_plan, v_until FROM tenants t WHERE t.id = p.tenant_id FOR UPDATE;
  IF p.kind = 'pack' THEN
    INSERT INTO tenant_packs (tenant_id, pack, units, source, reference)
    VALUES (p.tenant_id, p.item, p.units, 'transfer', p.id::text)
    ON CONFLICT (reference) DO NOTHING;
    v_until := NULL;
  ELSIF p.kind = 'addon' THEN
    SELECT max(a.active_until) INTO v_last FROM tenant_addons a
    WHERE a.tenant_id = p.tenant_id AND a.addon = p.item AND a.source = 'transfer'
      AND a.ended_at IS NULL AND a.active_until >= current_date;
    v_from := CASE WHEN v_last IS NULL THEN current_date ELSE v_last + 1 END;
    v_until := (coalesce(v_last, current_date) + make_interval(months => p.months))::date;
    INSERT INTO tenant_addons (tenant_id, addon, quantity, source, reference, active_from, active_until)
    VALUES (p.tenant_id, p.item, p.quantity, 'transfer', p.id::text, v_from, v_until)
    ON CONFLICT (reference) DO NOTHING;
  ELSE
    v_from := CASE WHEN v_plan = p.plan AND v_until >= current_date THEN v_until ELSE current_date END;
    v_until := (v_from + make_interval(months => p.months))::date;
    UPDATE tenants SET prepaid_plan = p.plan, prepaid_until = v_until, updated_at = now() WHERE tenants.id = p.tenant_id;
  END IF;
  UPDATE platform_proformas SET status = 'paid', paid_at = now(), paid_by = left(p_admin, 200) WHERE platform_proformas.id = p.id;
  result := 'paid';
  tenant_id := p.tenant_id;
  kind := p.kind;
  plan := p.plan;
  item := p.item;
  prepaid_until := v_until;
  RETURN NEXT;
END;
$$;
--> statement-breakpoint
-- Company-slot add-ons live on all of a user's own companies, for the cap
-- on how many companies one account may create.
CREATE OR REPLACE FUNCTION owned_company_slots(p_user_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(sum(a.quantity), 0)::integer
  FROM tenant_addons a
  JOIN tenant_memberships m ON m.tenant_id = a.tenant_id AND m.user_id = p_user_id AND m.role = 'owner'
  WHERE a.addon = 'company_slots'
    AND a.ended_at IS NULL
    AND a.active_from <= current_date
    AND (a.active_until IS NULL OR a.active_until >= current_date)
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION list_platform_proformas(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION mark_platform_proforma_paid(uuid, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION owned_company_slots(uuid) FROM PUBLIC;
--> statement-breakpoint
-- app-role-grants.sql repeats these after every migrate.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'faktur_app') THEN
    GRANT SELECT, INSERT ON "tenant_packs" TO faktur_app;
    REVOKE UPDATE, DELETE ON "tenant_packs" FROM faktur_app;
    GRANT UPDATE ("used") ON "tenant_packs" TO faktur_app;
    GRANT SELECT, INSERT, UPDATE ON "tenant_addons" TO faktur_app;
    REVOKE DELETE ON "tenant_addons" FROM faktur_app;
    GRANT EXECUTE ON FUNCTION list_platform_proformas(text) TO faktur_app;
    GRANT EXECUTE ON FUNCTION mark_platform_proforma_paid(uuid, text) TO faktur_app;
    GRANT EXECUTE ON FUNCTION owned_company_slots(uuid) TO faktur_app;
  END IF;
END
$$;
