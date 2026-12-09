-- Backups: more destinations (Dropbox, OneDrive, S3-compatible, GitHub),
-- a format choice (JSON, SQLite, ZIP with PDFs and attachments), retention,
-- and the table holding a webhook's ZIP until its signed download link expires.
ALTER TYPE "backup_destination_type" ADD VALUE IF NOT EXISTS 'dropbox';--> statement-breakpoint
ALTER TYPE "backup_destination_type" ADD VALUE IF NOT EXISTS 'onedrive';--> statement-breakpoint
ALTER TYPE "backup_destination_type" ADD VALUE IF NOT EXISTS 's3';--> statement-breakpoint
ALTER TYPE "backup_destination_type" ADD VALUE IF NOT EXISTS 'github';--> statement-breakpoint
ALTER TABLE "backup_destinations" ADD COLUMN IF NOT EXISTS "format" text;--> statement-breakpoint
ALTER TABLE "backup_destinations" ADD COLUMN IF NOT EXISTS "retention_count" integer;--> statement-breakpoint
ALTER TABLE "backup_destinations" ADD COLUMN IF NOT EXISTS "settings" jsonb;--> statement-breakpoint
ALTER TABLE "backup_destinations" DROP CONSTRAINT IF EXISTS "backup_destinations_format_check";--> statement-breakpoint
ALTER TABLE "backup_destinations" ADD CONSTRAINT "backup_destinations_format_check" CHECK ("format" IS NULL OR "format" IN ('json', 'sqlite', 'zip'));--> statement-breakpoint
ALTER TABLE "backup_destinations" DROP CONSTRAINT IF EXISTS "backup_destinations_retention_check";--> statement-breakpoint
ALTER TABLE "backup_destinations" ADD CONSTRAINT "backup_destinations_retention_check" CHECK ("retention_count" IS NULL OR "retention_count" BETWEEN 1 AND 365);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "backup_artifacts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "destination_id" uuid NOT NULL REFERENCES "backup_destinations"("id") ON DELETE CASCADE,
  "filename" text NOT NULL,
  "content_type" text NOT NULL,
  "content" bytea NOT NULL,
  "size_bytes" bigint NOT NULL,
  "sha256" text NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "backup_artifacts_destination_idx" ON "backup_artifacts" ("destination_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "backup_artifacts_expires_idx" ON "backup_artifacts" ("expires_at");--> statement-breakpoint
ALTER TABLE "backup_artifacts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "backup_artifacts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "backup_artifacts";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "backup_artifacts"
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'faktur_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "backup_artifacts" TO faktur_app;
  END IF;
END $$;
