-- Paddle Billing as an optional subscription provider (BILLING_PROVIDER=paddle,
-- docs/billing/paddle.md).
--
--   * billing_provider gets 'paddle', so Paddle webhooks land in
--     subscription_events under their own (provider, provider_event_id) key.
--     Nothing in this migration uses the new value, so ADD VALUE is safe
--     inside the migration's transaction.
--   * tenants.paddle_customer_id / paddle_subscription_id: the Paddle twin of
--     stripe_customer_id / stripe_subscription_id. Both stay NULL while the
--     provider is Stripe, so nothing changes for existing companies.
--   * find_tenant_id_by_paddle_subscription_id: Paddle events after the first
--     one name the subscription, not our tenant, and the webhook runs before
--     any tenant is set. Same narrow SECURITY DEFINER shape as
--     find_tenant_id_by_stripe_customer_id (rls-policies.sql repeats it).
ALTER TYPE "billing_provider" ADD VALUE IF NOT EXISTS 'paddle';
--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "paddle_customer_id" text;
--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "paddle_subscription_id" text;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tenants_paddle_subscription_id_idx" ON "tenants" ("paddle_subscription_id") WHERE "paddle_subscription_id" IS NOT NULL;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION find_tenant_id_by_paddle_subscription_id(p_paddle_subscription_id text)
RETURNS uuid
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id FROM tenants WHERE paddle_subscription_id = p_paddle_subscription_id LIMIT 1;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION find_tenant_id_by_paddle_subscription_id(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION find_tenant_id_by_paddle_subscription_id(text) TO faktur_app;
