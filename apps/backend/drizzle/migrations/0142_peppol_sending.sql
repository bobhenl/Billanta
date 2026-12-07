-- Peppol sending for BE and NO companies through Recommand.
-- Recommand registers a company only after the owner verifies it on the
-- provider's page, so a pending registration keeps that link (action_url),
-- and the verification webhook, which carries only the provider's company ID,
-- needs a narrow lookup from that ID to the tenant before RLS is set.
ALTER TABLE "einvoice_participants" ADD COLUMN IF NOT EXISTS "action_url" text;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION einvoice_tenant_for_provider_ref(p_provider text, p_provider_ref text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT tenant_id FROM einvoice_participants
  WHERE provider = p_provider AND provider_ref = p_provider_ref AND status <> 'deregistered'
  LIMIT 1;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION einvoice_tenant_for_provider_ref(text, text) FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'faktur_app') THEN
    GRANT EXECUTE ON FUNCTION einvoice_tenant_for_provider_ref(text, text) TO faktur_app;
  END IF;
END $$;
