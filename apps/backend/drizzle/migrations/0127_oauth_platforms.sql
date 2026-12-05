-- Billanta for platforms: a marketplace or shop builder lets its sellers
-- connect their company with OAuth 2.0 (authorization code + PKCE) and then
-- sends paid orders as invoices (src/oauth/, src/order-invoices/).
--
-- oauth_clients is global (registered by Billanta staff, no tenant_id). The
-- grant, its codes and tokens belong to the company that said yes, so they are
-- tenant tables under the usual policy. A token is resolved to its company by
-- the narrow SECURITY DEFINER lookups below, like find_active_api_key_by_hash.
--
-- Issuing an order invoice directly is off until the company switches it on
-- (tenants.order_issuing_*); order_invoices makes a retried webhook return
-- the first invoice instead of a second one.
CREATE TABLE IF NOT EXISTS "oauth_clients" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "client_id" varchar(64) NOT NULL,
  "name" text NOT NULL,
  "homepage_url" text,
  "redirect_uris" text[] NOT NULL DEFAULT '{}'::text[],
  "confidential" boolean NOT NULL DEFAULT true,
  "secret_hash" text,
  "secret_prefix" varchar(16),
  "allowed_scopes" text[] NOT NULL DEFAULT '{read,write}'::text[],
  "created_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  "disabled_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "oauth_clients_client_id_unique" ON "oauth_clients" ("client_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "oauth_grants" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "client_id" uuid NOT NULL REFERENCES "oauth_clients"("id") ON DELETE CASCADE,
  "granted_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "scopes" text[] NOT NULL DEFAULT '{}'::text[],
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  "last_used_at" timestamp with time zone,
  "revoked_at" timestamp with time zone,
  "revoked_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL
);
--> statement-breakpoint
-- One live connection per company and app; consenting again updates it.
CREATE UNIQUE INDEX IF NOT EXISTS "oauth_grants_active_unique" ON "oauth_grants" ("tenant_id", "client_id") WHERE "revoked_at" IS NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "oauth_authorization_codes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "grant_id" uuid NOT NULL REFERENCES "oauth_grants"("id") ON DELETE CASCADE,
  "code_hash" text NOT NULL,
  "redirect_uri" text NOT NULL,
  "scopes" text[] NOT NULL,
  "code_challenge" varchar(128) NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "used_at" timestamp with time zone,
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "oauth_authorization_codes_hash_unique" ON "oauth_authorization_codes" ("code_hash");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "oauth_tokens" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "grant_id" uuid NOT NULL REFERENCES "oauth_grants"("id") ON DELETE CASCADE,
  "kind" varchar(8) NOT NULL,
  "token_hash" text NOT NULL,
  "scopes" text[] NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "revoked_at" timestamp with time zone,
  -- Set when a refresh token was exchanged for a new pair. Seeing it again means it leaked.
  "rotated_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "oauth_tokens" DROP CONSTRAINT IF EXISTS "oauth_tokens_kind_check";
--> statement-breakpoint
ALTER TABLE "oauth_tokens" ADD CONSTRAINT "oauth_tokens_kind_check" CHECK ("kind" IN ('access', 'refresh'));
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "oauth_tokens_hash_unique" ON "oauth_tokens" ("token_hash");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "oauth_tokens_grant_idx" ON "oauth_tokens" ("grant_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "order_invoices" (
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  -- "oauth:<oauth_clients.id>" or "key:<api_keys.id>": order ids are unique per platform, not globally.
  "credential" varchar(64) NOT NULL,
  "order_id" varchar(100) NOT NULL,
  "invoice_id" uuid REFERENCES "invoices"("id") ON DELETE SET NULL,
  "issued" boolean NOT NULL DEFAULT false,
  "draft_reason" varchar(40),
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  PRIMARY KEY ("tenant_id", "credential", "order_id")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "order_invoices_issued_idx" ON "order_invoices" ("tenant_id", "created_at") WHERE "issued";
--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "order_issuing_enabled_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "order_issuing_enabled_by" uuid REFERENCES "users"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "order_issuing_daily_limit" integer NOT NULL DEFAULT 50;
--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "order_issuing_max_amount" numeric(14, 2);
--> statement-breakpoint
ALTER TABLE "oauth_grants" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "oauth_grants" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "oauth_grants";
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "oauth_grants"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
--> statement-breakpoint
ALTER TABLE "oauth_authorization_codes" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "oauth_authorization_codes" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "oauth_authorization_codes";
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "oauth_authorization_codes"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
--> statement-breakpoint
ALTER TABLE "oauth_tokens" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "oauth_tokens" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "oauth_tokens";
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "oauth_tokens"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
--> statement-breakpoint
ALTER TABLE "order_invoices" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "order_invoices" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "order_invoices";
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "order_invoices"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
--> statement-breakpoint
-- A live access token -> its company, before the company is known (the
-- request path of every OAuth call). Same shape and hardening as
-- find_active_api_key_by_hash: exact hash match, nothing but ids and scopes.
CREATE OR REPLACE FUNCTION find_active_oauth_access_token_by_hash(p_token_hash text)
RETURNS TABLE (id uuid, tenant_id uuid, grant_id uuid, client_id uuid, scopes text[])
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT t.id, t.tenant_id, t.grant_id, g.client_id, t.scopes
  FROM oauth_tokens t
  JOIN oauth_grants g ON g.id = t.grant_id
  JOIN oauth_clients c ON c.id = g.client_id
  WHERE t.token_hash = p_token_hash
    AND t.kind = 'access'
    AND t.revoked_at IS NULL
    AND t.expires_at > now()
    AND g.revoked_at IS NULL
    AND c.disabled_at IS NULL
  LIMIT 1;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION find_active_oauth_access_token_by_hash(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION find_active_oauth_access_token_by_hash(text) TO faktur_app;
--> statement-breakpoint
-- The company of an authorization code, used or not, so the token endpoint
-- can open that company's transaction and see a replayed code. Only the id.
CREATE OR REPLACE FUNCTION find_oauth_code_tenant(p_code_hash text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT tenant_id FROM oauth_authorization_codes WHERE code_hash = p_code_hash LIMIT 1;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION find_oauth_code_tenant(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION find_oauth_code_tenant(text) TO faktur_app;
--> statement-breakpoint
-- The company of a token of either kind, revoked or not (refresh and revoke).
CREATE OR REPLACE FUNCTION find_oauth_token_tenant(p_token_hash text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT tenant_id FROM oauth_tokens WHERE token_hash = p_token_hash LIMIT 1;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION find_oauth_token_tenant(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION find_oauth_token_tenant(text) TO faktur_app;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'faktur_app') THEN
    GRANT SELECT, INSERT, UPDATE ON "oauth_clients", "oauth_grants" TO faktur_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "oauth_authorization_codes", "oauth_tokens" TO faktur_app;
    GRANT SELECT, INSERT, UPDATE ON "order_invoices" TO faktur_app;
  END IF;
END $$;
