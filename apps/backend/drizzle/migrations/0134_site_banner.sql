-- Site-wide banner (maintenance, incident, new feature) shown on the public
-- site and in the dashboard, set by staff at /admin/site-banner.
--
-- A single settings row (id = 1), global like subscription_plans: it is the
-- same for every visitor, so there is no tenant and no RLS. The text is a
-- preset (translated by the frontend, with params such as the maintenance
-- time) or staff's own custom text; it stops showing at expires_at.
CREATE TABLE IF NOT EXISTS "site_banner" (
  "id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
  "enabled" boolean NOT NULL DEFAULT false,
  "preset" varchar(24) NOT NULL DEFAULT '',
  "params" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "custom_text" text,
  "severity" varchar(8) NOT NULL DEFAULT 'info',
  "expires_at" timestamp with time zone,
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_by" uuid REFERENCES "users"("id") ON DELETE SET NULL
);
--> statement-breakpoint
ALTER TABLE "site_banner" DROP CONSTRAINT IF EXISTS "site_banner_single_row";
--> statement-breakpoint
ALTER TABLE "site_banner" ADD CONSTRAINT "site_banner_single_row" CHECK ("id" = 1);
--> statement-breakpoint
ALTER TABLE "site_banner" DROP CONSTRAINT IF EXISTS "site_banner_preset_check";
--> statement-breakpoint
ALTER TABLE "site_banner" ADD CONSTRAINT "site_banner_preset_check" CHECK ("preset" IN ('', 'maintenance', 'incident', 'new_feature'));
--> statement-breakpoint
ALTER TABLE "site_banner" DROP CONSTRAINT IF EXISTS "site_banner_severity_check";
--> statement-breakpoint
ALTER TABLE "site_banner" ADD CONSTRAINT "site_banner_severity_check" CHECK ("severity" IN ('info', 'warn', 'err'));
--> statement-breakpoint
INSERT INTO "site_banner" ("id") VALUES (1) ON CONFLICT ("id") DO NOTHING;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'faktur_app') THEN
    GRANT SELECT, UPDATE ON "site_banner" TO faktur_app;
  END IF;
END $$;
