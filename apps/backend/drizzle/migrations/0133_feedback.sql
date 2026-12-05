-- Feedback board and public roadmap (/feedback, /admin/feedback).
--
--   * feedback: GLOBAL table, no tenant_id and no RLS. An idea is about
--     Billanta itself, not about a company's books, and the public board
--     shows approved ideas to everyone. Privacy is kept in the API instead:
--     public endpoints select a fixed list of public columns, only approved
--     non-bug rows, and never email, user_id or page_url (see
--     src/feedback/feedback-public.ts and its spec).
--   * feedback_votes: one vote per user and item (the primary key); the
--     count is cached on feedback.votes for sorting.
--   * users.feedback_emails: the author's opt-out of status e-mails.
--   * enqueue_feedback_status_email: the only way a status e-mail reaches the
--     outbox. Like the newsletter (0076) the row has no tenant, so tenant
--     contexts never see it. The function re-reads everything itself: the
--     status must be planned/done/declined and the item's current one, not
--     already mailed for it, the author's address verified and the opt-out
--     still on. It claims mailed_status in the same statement, so the same
--     status is never mailed twice.
CREATE TABLE IF NOT EXISTS "feedback" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "kind" varchar(8) NOT NULL DEFAULT 'idea',
  "subject" varchar(120) NOT NULL,
  "body" text NOT NULL,
  "page_url" varchar(500),
  "user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "email" varchar(320),
  "locale" varchar(2) NOT NULL DEFAULT 'cs',
  "status" varchar(12) NOT NULL DEFAULT 'open',
  "review" varchar(12) NOT NULL DEFAULT 'pending',
  "votes" integer NOT NULL DEFAULT 0,
  "admin_note" text,
  "status_changed_at" timestamp with time zone,
  "mailed_status" varchar(12),
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "feedback" DROP CONSTRAINT IF EXISTS "feedback_kind_check";
--> statement-breakpoint
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_kind_check" CHECK ("kind" IN ('bug', 'idea', 'other'));
--> statement-breakpoint
ALTER TABLE "feedback" DROP CONSTRAINT IF EXISTS "feedback_status_check";
--> statement-breakpoint
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_status_check" CHECK ("status" IN ('open', 'planned', 'done', 'declined'));
--> statement-breakpoint
ALTER TABLE "feedback" DROP CONSTRAINT IF EXISTS "feedback_review_check";
--> statement-breakpoint
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_review_check" CHECK ("review" IN ('pending', 'approved', 'rejected'));
--> statement-breakpoint
ALTER TABLE "feedback" DROP CONSTRAINT IF EXISTS "feedback_locale_check";
--> statement-breakpoint
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_locale_check" CHECK ("locale" IN ('cs', 'sk', 'en', 'de', 'pl', 'uk', 'hu', 'ro', 'fr', 'es', 'it', 'nl', 'pt'));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "feedback_public_idx" ON "feedback" ("status", "votes" DESC) WHERE "review" = 'approved' AND "kind" <> 'bug';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "feedback_user_idx" ON "feedback" ("user_id", "created_at" DESC) WHERE "user_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "feedback_review_idx" ON "feedback" ("review", "created_at" DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "feedback_votes" (
  "feedback_id" uuid NOT NULL REFERENCES "feedback"("id") ON DELETE CASCADE,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  PRIMARY KEY ("feedback_id", "user_id")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "feedback_votes_user_idx" ON "feedback_votes" ("user_id");
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "feedback_emails" boolean NOT NULL DEFAULT true;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'faktur_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "feedback" TO faktur_app;
    GRANT SELECT, INSERT, DELETE ON "feedback_votes" TO faktur_app;
  END IF;
END $$;
--> statement-breakpoint
DROP FUNCTION IF EXISTS enqueue_feedback_status_email(uuid, text, text, text, text, jsonb);
--> statement-breakpoint
-- Returns the outbox row id, or NULL when nothing may be sent (wrong or
-- already mailed status, no verified address, opted out, key already queued).
CREATE FUNCTION enqueue_feedback_status_email(p_feedback_id uuid, p_status text, p_subject text, p_html text, p_text text, p_headers jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_email text;
  v_id uuid;
BEGIN
  IF p_status NOT IN ('planned', 'done', 'declined') THEN
    RETURN NULL;
  END IF;
  UPDATE feedback f
  SET mailed_status = p_status
  FROM users u
  WHERE f.id = p_feedback_id
    AND f.status = p_status
    AND f.mailed_status IS DISTINCT FROM p_status
    AND u.id = f.user_id
    -- Proven address, as for PlatformAdminGuard: confirmed by e-mail or a Google sign-in.
    AND (u.email_verified IS NOT NULL OR EXISTS (SELECT 1 FROM accounts a WHERE a.user_id = u.id AND a.provider = 'google'))
    AND u.feedback_emails
  RETURNING u.id, u.email INTO v_user_id, v_email;
  IF v_email IS NULL THEN
    RETURN NULL;
  END IF;
  INSERT INTO email_outbox (tenant_id, user_id, kind, category, idempotency_key, recipient, subject, html, text_body, headers)
  VALUES (
    NULL, v_user_id, 'feedback_status', 'notification',
    'feedback_status:' || p_feedback_id::text || ':' || p_status,
    v_email, left(p_subject, 300), p_html, p_text, coalesce(p_headers, '{}'::jsonb)
  )
  ON CONFLICT ("idempotency_key") WHERE "tenant_id" IS NULL DO NOTHING
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION enqueue_feedback_status_email(uuid, text, text, text, text, jsonb) FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'faktur_app') THEN
    GRANT EXECUTE ON FUNCTION enqueue_feedback_status_email(uuid, text, text, text, text, jsonb) TO faktur_app;
  END IF;
END $$;
