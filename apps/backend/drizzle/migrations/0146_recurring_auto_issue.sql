-- Recurring invoices were promised as "issued and e-mailed automatically", but
-- the cron only ever made drafts and nothing in the dashboard used the API.
-- Templates now carry a mode (draft for review / auto issue and e-mail), the
-- member whose permissions an auto run uses, a start date the month-end
-- anchor comes from, an optional end (date or run count), due-in days, a
-- soft delete and the last run's outcome.
-- invoices.recurring_template_id + recurring_run_date is unique, so a cron
-- retry for the same scheduled date can never create (or issue) a second
-- invoice. Both tables already have RLS, nothing to add.
ALTER TABLE "recurring_invoice_templates" ADD COLUMN IF NOT EXISTS "mode" varchar(8) DEFAULT 'draft' NOT NULL;
--> statement-breakpoint
ALTER TABLE "recurring_invoice_templates" ADD COLUMN IF NOT EXISTS "auto_issue_user_id" uuid;
--> statement-breakpoint
ALTER TABLE "recurring_invoice_templates" ADD COLUMN IF NOT EXISTS "start_date" timestamp with time zone;
--> statement-breakpoint
UPDATE "recurring_invoice_templates" SET "start_date" = "next_run_date" WHERE "start_date" IS NULL;
--> statement-breakpoint
ALTER TABLE "recurring_invoice_templates" ALTER COLUMN "start_date" SET DEFAULT now();
--> statement-breakpoint
ALTER TABLE "recurring_invoice_templates" ALTER COLUMN "start_date" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "recurring_invoice_templates" ADD COLUMN IF NOT EXISTS "end_date" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "recurring_invoice_templates" ADD COLUMN IF NOT EXISTS "max_runs" integer;
--> statement-breakpoint
ALTER TABLE "recurring_invoice_templates" ADD COLUMN IF NOT EXISTS "runs_count" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "recurring_invoice_templates" ADD COLUMN IF NOT EXISTS "due_in_days" integer;
--> statement-breakpoint
ALTER TABLE "recurring_invoice_templates" ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "recurring_invoice_templates" ADD COLUMN IF NOT EXISTS "last_run_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "recurring_invoice_templates" ADD COLUMN IF NOT EXISTS "last_outcome" jsonb;
--> statement-breakpoint
ALTER TABLE "recurring_invoice_templates" DROP CONSTRAINT IF EXISTS "recurring_invoice_templates_auto_issue_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "recurring_invoice_templates" ADD CONSTRAINT "recurring_invoice_templates_auto_issue_user_id_users_id_fk" FOREIGN KEY ("auto_issue_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "recurring_invoice_templates" DROP CONSTRAINT IF EXISTS "recurring_invoice_templates_mode_check";
--> statement-breakpoint
ALTER TABLE "recurring_invoice_templates" ADD CONSTRAINT "recurring_invoice_templates_mode_check" CHECK ("mode" IN ('draft', 'auto'));
--> statement-breakpoint
ALTER TABLE "recurring_invoice_templates" DROP CONSTRAINT IF EXISTS "recurring_invoice_templates_max_runs_check";
--> statement-breakpoint
ALTER TABLE "recurring_invoice_templates" ADD CONSTRAINT "recurring_invoice_templates_max_runs_check" CHECK ("max_runs" IS NULL OR "max_runs" >= 1);
--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "recurring_template_id" uuid;
--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "recurring_run_date" date;
--> statement-breakpoint
ALTER TABLE "invoices" DROP CONSTRAINT IF EXISTS "invoices_recurring_template_id_recurring_invoice_templates_id_fk";
--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_recurring_template_id_recurring_invoice_templates_id_fk" FOREIGN KEY ("recurring_template_id") REFERENCES "public"."recurring_invoice_templates"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "invoices_recurring_run_unique" ON "invoices" USING btree ("recurring_template_id","recurring_run_date") WHERE recurring_template_id IS NOT NULL;
