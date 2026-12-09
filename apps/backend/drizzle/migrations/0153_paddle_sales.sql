-- Paddle sales for the admin revenue overview (platform-insights).
--
-- Paddle is the merchant of record: the buyer buys from Paddle, not from us,
-- so these sales must not reach the EC Sales List. platform_ec_sales_list
-- (0140) stays as it is and this is a second, narrower function the admin
-- overview adds up next to it.
--
-- A sale is a completed Paddle transaction with money in it, a subscription
-- payment or a one-off one (a plan period, packs), read from the webhook
-- rows in subscription_events: one per transaction however often Paddle
-- delivered it. The amount is net of VAT like the Stripe rows (total minus
-- tax, after discounts); Paddle's own fee and later refunds are not taken
-- off. The provider is compared as text: 'paddle' was added to the enum in
-- 0152, which may run in the same transaction.
CREATE OR REPLACE FUNCTION platform_paddle_sales(p_from timestamptz, p_to timestamptz)
RETURNS TABLE (source text, paid_at timestamptz, currency text, amount_minor bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT 'paddle'::text, s.paid_at, s.currency, s.amount_minor
  FROM (
    SELECT DISTINCT ON (e.raw_payload->>'id')
      COALESCE((e.raw_payload->>'billed_at')::timestamptz, (e.raw_payload->>'updated_at')::timestamptz, e.created_at) AS paid_at,
      upper(e.raw_payload->>'currency_code') AS currency,
      (e.raw_payload->'details'->'totals'->>'total')::bigint
        - COALESCE((e.raw_payload->'details'->'totals'->>'tax')::bigint, 0) AS amount_minor
    FROM subscription_events e
    WHERE e.provider::text = 'paddle'
      AND e.event_type = 'transaction.completed'
      AND e.raw_payload->>'id' IS NOT NULL
      AND e.raw_payload->'details'->'totals'->>'total' ~ '^[0-9]+$'
      AND COALESCE(e.raw_payload->'details'->'totals'->>'tax', '0') ~ '^[0-9]+$'
    ORDER BY e.raw_payload->>'id', e.created_at
  ) s
  WHERE s.amount_minor > 0 AND s.paid_at >= p_from AND s.paid_at < p_to;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION platform_paddle_sales(timestamptz, timestamptz) FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'faktur_app') THEN
    GRANT EXECUTE ON FUNCTION platform_paddle_sales(timestamptz, timestamptz) TO faktur_app;
  END IF;
END $$;
