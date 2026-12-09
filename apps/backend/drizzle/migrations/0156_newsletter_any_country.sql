-- The newsletter takes subscribers from every country a company can pick at
-- onboarding (CZ, SK and the open packs), so the CZ/SK check becomes a shape
-- check. Which codes are open is decided by the API (EXTRA_COUNTRIES), not
-- here, so opening a country needs no migration.
ALTER TABLE "newsletter_subscribers" DROP CONSTRAINT IF EXISTS "newsletter_subscribers_country_check";
--> statement-breakpoint
ALTER TABLE "newsletter_subscribers" ADD CONSTRAINT "newsletter_subscribers_country_check" CHECK ("country" ~ '^[A-Z]{2}$');
--> statement-breakpoint
ALTER TABLE "newsletter_issues" DROP CONSTRAINT IF EXISTS "newsletter_issues_country_check";
--> statement-breakpoint
ALTER TABLE "newsletter_issues" ADD CONSTRAINT "newsletter_issues_country_check" CHECK ("country" IS NULL OR "country" ~ '^[A-Z]{2}$');
