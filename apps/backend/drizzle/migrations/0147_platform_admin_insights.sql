-- Owner insights for Billanta staff (src/platform-insights/, PlatformAdminGuard
-- plus a fresh step-up): counts, signups, issued-invoice counts and a
-- customer list across companies. Companies, memberships, invoices and the
-- audit log are tenant tables under FORCE RLS, so a cross-company count
-- cannot come from the pool; like platform_ec_sales_list (0140) it goes
-- through narrow SECURITY DEFINER functions with a fixed search_path.
--
-- What they return is the whole point, so it is kept small:
--   * platform_admin_overview: counts only (jsonb), nothing per company.
--   * platform_admin_plan_rows: the plan columns of every company and
--     nothing that names it, so the backend can work out plans, trials and
--     the MRR estimate with the same planSummary() the app uses.
--   * platform_admin_companies: one row per company with its name, country,
--     dates, member and issued-invoice counts and the owner's e-mail already
--     masked here (ve***@gmail.com), so a full address never leaves the
--     database. Besides it, of the owner only: whether the address is
--     verified, the signup source and the last sign-in and activity. No
--     invoice contents or sums, no clients, no bank details, no tokens or keys.
-- Demo playgrounds (and classroom companies, which are demos too) are left out.
-- The caveat of 0144 applies: faktur_app may execute them, and the real
-- narrowing would be a separate admin database login.
--
-- users.last_login_at: when the person last signed in, stamped by the
-- frontend when it creates the session (auth.ts). Sessions live 30 days, so
-- their created_at says little; only the time is kept, no IP or user agent.
-- Activity comes from audit_log, the one place that records what people do.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "last_login_at" timestamp with time zone;
--> statement-breakpoint
DROP FUNCTION IF EXISTS platform_admin_overview(integer, integer);
--> statement-breakpoint
CREATE FUNCTION platform_admin_overview(p_weeks integer, p_months integer)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH params AS (
    SELECT least(greatest(coalesce(p_weeks, 12), 1), 52) AS weeks,
           least(greatest(coalesce(p_months, 12), 1), 36) AS months
  ),
  weeks AS (
    SELECT g.week
    FROM params, generate_series(date_trunc('week', now()) - make_interval(weeks => params.weeks - 1), date_trunc('week', now()), interval '1 week') AS g(week)
  ),
  months AS (
    SELECT g.month
    FROM params, generate_series(date_trunc('month', now()) - make_interval(months => params.months - 1), date_trunc('month', now()), interval '1 month') AS g(month)
  )
  SELECT jsonb_build_object(
    'users', (SELECT count(*) FROM users WHERE NOT is_demo),
    'companies', (SELECT count(*) FROM tenants WHERE NOT is_demo),
    'demoCompanies', (SELECT count(*) FROM tenants WHERE is_demo),
    'signupsByWeek', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'week', to_char(w.week, 'YYYY-MM-DD'),
        'users', (SELECT count(*) FROM users u WHERE NOT u.is_demo AND u.created_at >= w.week AND u.created_at < w.week + interval '7 days'),
        'companies', (SELECT count(*) FROM tenants t WHERE NOT t.is_demo AND t.created_at >= w.week AND t.created_at < w.week + interval '7 days')
      ) ORDER BY w.week), '[]'::jsonb)
      FROM weeks w
    ),
    'invoicesByMonth', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'month', to_char(m.month, 'YYYY-MM'),
        'count', (
          SELECT count(*) FROM invoices i JOIN tenants t ON t.id = i.tenant_id
          WHERE NOT t.is_demo AND i.document_type = 'invoice' AND i.status IN ('issued', 'paid', 'cancelled')
            AND coalesce(i.issued_at, i.issue_date) >= m.month AND coalesce(i.issued_at, i.issue_date) < m.month + interval '1 month'
        )
      ) ORDER BY m.month), '[]'::jsonb)
      FROM months m
    ),
    'countries', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('country', c.country, 'companies', c.n) ORDER BY c.n DESC, c.country), '[]'::jsonb)
      FROM (SELECT country, count(*) AS n FROM tenants WHERE NOT is_demo GROUP BY country) c
    )
  )
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION platform_admin_overview(integer, integer) FROM PUBLIC;
--> statement-breakpoint
DROP FUNCTION IF EXISTS platform_admin_plan_rows();
--> statement-breakpoint
CREATE FUNCTION platform_admin_plan_rows()
RETURNS TABLE (
  home_currency text, plan_enforced boolean, trial_plan text, trial_started_at timestamptz, trial_ends_at timestamptz,
  prepaid_plan text, prepaid_until text, subscription_plan text, subscription_status text,
  subscription_currency text, subscription_interval text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT t.home_currency::text, t.plan_enforced, t.trial_plan::text, t.trial_started_at, t.trial_ends_at,
         t.prepaid_plan::text, to_char(t.prepaid_until, 'YYYY-MM-DD'), t.subscription_plan::text, t.subscription_status::text,
         t.subscription_currency::text, t.subscription_interval::text
  FROM tenants t
  WHERE NOT t.is_demo
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION platform_admin_plan_rows() FROM PUBLIC;
--> statement-breakpoint
DROP FUNCTION IF EXISTS platform_admin_companies(integer, integer);
--> statement-breakpoint
CREATE FUNCTION platform_admin_companies(p_limit integer, p_offset integer)
RETURNS TABLE (
  company_name text, country text, created_at timestamptz,
  last_login_at timestamptz, last_activity_at timestamptz,
  user_count bigint, invoice_count bigint,
  owner_email_masked text, owner_email_verified boolean, owner_signup_source text,
  owner_last_login_at timestamptz, owner_last_activity_at timestamptz,
  home_currency text, plan_enforced boolean, trial_plan text, trial_started_at timestamptz, trial_ends_at timestamptz,
  prepaid_plan text, prepaid_until text, subscription_plan text, subscription_status text,
  subscription_currency text, subscription_interval text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    t.company_name,
    t.country::text,
    t.created_at,
    (SELECT max(u.last_login_at) FROM tenant_memberships m JOIN users u ON u.id = m.user_id WHERE m.tenant_id = t.id),
    (SELECT max(a.created_at) FROM audit_log a WHERE a.tenant_id = t.id),
    (SELECT count(*) FROM tenant_memberships m WHERE m.tenant_id = t.id),
    (SELECT count(*) FROM invoices i WHERE i.tenant_id = t.id AND i.document_type = 'invoice' AND i.status IN ('issued', 'paid', 'cancelled')),
    CASE
      WHEN position('@' IN o.email) < 2 THEN NULL
      ELSE left(substring(o.email FROM '^(.*)@[^@]*$'), CASE WHEN length(substring(o.email FROM '^(.*)@[^@]*$')) <= 2 THEN 1 ELSE 2 END)
           || '***@' || substring(o.email FROM '@([^@]*)$')
    END,
    o.email_verified IS NOT NULL,
    o.signup_source::text,
    o.last_login_at,
    (SELECT max(a.created_at) FROM audit_log a WHERE a.tenant_id = t.id AND a.user_id = o.id),
    t.home_currency::text, t.plan_enforced, t.trial_plan::text, t.trial_started_at, t.trial_ends_at,
    t.prepaid_plan::text, to_char(t.prepaid_until, 'YYYY-MM-DD'), t.subscription_plan::text, t.subscription_status::text,
    t.subscription_currency::text, t.subscription_interval::text
  FROM tenants t
  -- The first owner; only these columns of the user are read, the e-mail only to mask it above.
  LEFT JOIN LATERAL (
    SELECT u.id, u.email, u.email_verified, u.signup_source, u.last_login_at
    FROM tenant_memberships m JOIN users u ON u.id = m.user_id
    WHERE m.tenant_id = t.id AND m.role = 'owner'
    ORDER BY m.created_at
    LIMIT 1
  ) o ON true
  WHERE NOT t.is_demo
  ORDER BY t.created_at DESC, t.id
  LIMIT least(greatest(coalesce(p_limit, 50), 1), 200)
  OFFSET greatest(coalesce(p_offset, 0), 0)
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION platform_admin_companies(integer, integer) FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'faktur_app') THEN
    GRANT EXECUTE ON FUNCTION platform_admin_overview(integer, integer) TO faktur_app;
    GRANT EXECUTE ON FUNCTION platform_admin_plan_rows() TO faktur_app;
    GRANT EXECUTE ON FUNCTION platform_admin_companies(integer, integer) TO faktur_app;
  END IF;
END $$;
