-- Signup sends a "confirm your email" link (frontend lib/email-verification.ts).
-- It goes through the outbox like the other account e-mails, so
-- enqueue_account_email (0062) has to accept the new kind. Same body
-- otherwise; the 24-hour link fits the existing 1440-minute cap.
DROP FUNCTION IF EXISTS enqueue_account_email(text, text, text, text, text, uuid, integer);
--> statement-breakpoint
CREATE FUNCTION enqueue_account_email(p_kind text, p_recipient text, p_subject text, p_html text, p_text text, p_user_id uuid, p_valid_minutes integer)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF p_kind NOT IN ('password_reset', 'email_change', 'email_verify') THEN
    RAISE EXCEPTION 'enqueue_account_email: unsupported kind %', p_kind;
  END IF;
  IF coalesce(btrim(p_recipient), '') = '' THEN
    RAISE EXCEPTION 'enqueue_account_email: recipient is required';
  END IF;
  INSERT INTO email_outbox (tenant_id, user_id, kind, category, idempotency_key, recipient, subject, html, text_body, expires_at)
  VALUES (
    NULL, p_user_id, p_kind, 'transactional', p_kind || ':' || gen_random_uuid()::text,
    left(btrim(p_recipient), 320), left(p_subject, 300), p_html, p_text,
    now() + make_interval(mins => least(greatest(coalesce(p_valid_minutes, 60), 1), 1440))
  )
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION enqueue_account_email(text, text, text, text, text, uuid, integer) FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'faktur_app') THEN
    GRANT EXECUTE ON FUNCTION enqueue_account_email(text, text, text, text, text, uuid, integer) TO faktur_app;
  END IF;
END $$;
