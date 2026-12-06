-- Demo companies for the country packs a deployment opens (EXTRA_COUNTRIES):
-- intl_company and intl_freelancer. The country is picked on /demo and set
-- by the seeder through RLS, so create_demo_tenant stays as it is; only the
-- demo_kind check from 0070 is widened. Drop-then-add keeps it idempotent.
ALTER TABLE "tenants" DROP CONSTRAINT IF EXISTS "tenants_demo_kind_check";
--> statement-breakpoint
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_demo_kind_check"
  CHECK ("demo_kind" IS NULL OR "demo_kind" IN ('cz_vat_sro', 'cz_freelancer', 'cz_pausal', 'sk_vat_sro', 'sk_freelancer', 'sk_vat_freelancer', 'intl_company', 'intl_freelancer'));
