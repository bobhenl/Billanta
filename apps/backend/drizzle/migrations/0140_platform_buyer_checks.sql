-- Evidence for Billanta's own sales (plans, packs, add-ons) and the
-- souhrnné hlášení (EC Sales List) built from them.
--
--   * platform_buyer_checks: one row per passed business-buyer check at a
--     Checkout or a proforma request (src/billing/business-buyer.ts): which
--     ID proved the buyer a business, how (our checksum or VIES), the VIES
--     consultation number and date, and the VAT treatment it led to. The
--     Stripe webhook later adds what the buyer confirmed in Checkout
--     (billing country, tax IDs) and flags a mismatch. Kept as proof for
--     the tax office (art. 18 Implementing Regulation 282/2011, § 9 ZDPH),
--     so the app may add and complete rows but never delete them.
--   * platform_ec_sales_list(from, to): every paid platform sale in the
--     range across companies, for the admin export only (PlatformAdminGuard,
--     src/billing/admin-billing.controller.ts). Stripe sales come from the
--     recorded invoice.paid events, bank transfers from paid proformas.
CREATE TABLE IF NOT EXISTS "platform_buyer_checks" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "checked_at" timestamp with time zone NOT NULL DEFAULT now(),
  "purpose" varchar(16) NOT NULL,
  "country" char(2) NOT NULL,
  "treatment" varchar(20) NOT NULL,
  "id_kind" varchar(10) NOT NULL,
  "id_key" varchar(32) NOT NULL,
  "id_value" text NOT NULL,
  "id_source" varchar(8) NOT NULL,
  "vat_id" text,
  "vies_state" varchar(16),
  "vies_consultation_number" text,
  "vies_request_date" text,
  "vies_name" text,
  "stripe_session_id" text,
  "proforma_id" uuid,
  "checkout_country" char(2),
  "checkout_tax_ids" jsonb,
  "checkout_mismatch" boolean,
  "completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "platform_buyer_checks_tenant_idx" ON "platform_buyer_checks" ("tenant_id", "checked_at" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "platform_buyer_checks_session_idx" ON "platform_buyer_checks" ("stripe_session_id") WHERE "stripe_session_id" IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "platform_buyer_checks" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "platform_buyer_checks" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "platform_buyer_checks";
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "platform_buyer_checks"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'faktur_app') THEN
    GRANT SELECT, INSERT ON "platform_buyer_checks" TO faktur_app;
    REVOKE UPDATE, DELETE ON "platform_buyer_checks" FROM faktur_app;
    GRANT UPDATE ("checkout_country", "checkout_tax_ids", "checkout_mismatch", "completed_at") ON "platform_buyer_checks" TO faktur_app;
  END IF;
END $$;
--> statement-breakpoint
DROP FUNCTION IF EXISTS platform_ec_sales_list(timestamptz, timestamptz);
--> statement-breakpoint
CREATE FUNCTION platform_ec_sales_list(p_from timestamptz, p_to timestamptz)
RETURNS TABLE (
  source text, ref text, tenant_id uuid, company_name text, tenant_country char(2),
  paid_at timestamptz, currency text, amount_minor bigint, buyer_country text, buyer_vat_id text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  -- Card: the invoice Stripe issued, with the tax ID and address printed on it.
  SELECT
    'stripe'::text,
    e.raw_payload->>'id',
    e.tenant_id,
    t.company_name,
    t.country,
    to_timestamp(COALESCE((e.raw_payload->'status_transitions'->>'paid_at')::bigint, (e.raw_payload->>'created')::bigint)),
    upper(e.raw_payload->>'currency'),
    COALESCE((e.raw_payload->>'total_excluding_tax')::bigint, (e.raw_payload->>'total')::bigint),
    upper(COALESCE(e.raw_payload->'customer_address'->>'country', t.country)),
    (SELECT x->>'value' FROM jsonb_array_elements(COALESCE(e.raw_payload->'customer_tax_ids', '[]'::jsonb)) x
      WHERE x->>'type' = 'eu_vat' LIMIT 1)
  FROM subscription_events e
  JOIN tenants t ON t.id = e.tenant_id
  WHERE e.provider = 'stripe' AND e.event_type = 'invoice.paid'
    AND COALESCE((e.raw_payload->>'total')::bigint, 0) > 0
    AND to_timestamp(COALESCE((e.raw_payload->'status_transitions'->>'paid_at')::bigint, (e.raw_payload->>'created')::bigint)) >= p_from
    AND to_timestamp(COALESCE((e.raw_payload->'status_transitions'->>'paid_at')::bigint, (e.raw_payload->>'created')::bigint)) < p_to
  UNION ALL
  -- Bank transfer: a paid proforma, with the VAT ID of the check made when it was requested.
  SELECT
    'proforma'::text,
    p.number::text,
    p.tenant_id,
    t.company_name,
    t.country,
    p.paid_at,
    p.currency::text,
    p.amount_minor::bigint,
    t.country::text,
    COALESCE(
      (SELECT c.vat_id FROM platform_buyer_checks c WHERE c.proforma_id = p.id ORDER BY c.checked_at DESC LIMIT 1),
      (SELECT c.vat_id FROM platform_buyer_checks c WHERE c.tenant_id = p.tenant_id AND c.checked_at <= p.created_at ORDER BY c.checked_at DESC LIMIT 1)
    )
  FROM platform_proformas p
  JOIN tenants t ON t.id = p.tenant_id
  WHERE p.status = 'paid' AND p.paid_at >= p_from AND p.paid_at < p_to;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION platform_ec_sales_list(timestamptz, timestamptz) FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'faktur_app') THEN
    GRANT EXECUTE ON FUNCTION platform_ec_sales_list(timestamptz, timestamptz) TO faktur_app;
  END IF;
END $$;
