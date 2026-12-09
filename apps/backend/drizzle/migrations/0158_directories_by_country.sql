-- The accountant directory (/accountants) and the business directory
-- (/directory) open to every country, not just Czechia and Slovakia. Each
-- public page lists the visitor's country by default, so the anonymous reads
-- now say which country a listing belongs to:
--
--   * public_accountant_listings() adds `country`: the company's tax country
--     (tenants.country). The listing itself stores no country, so it cannot
--     drift from the company's. Adding a column changes the return type, so
--     the function is dropped and created again, with the same grants.
--   * public_directory_profiles() no longer requires a town. Towns are Czech
--     and Slovak municipalities (the town pages), which a company elsewhere
--     cannot pick; its listing shows on the hub and trade pages of its
--     country. The country column (address_country) was there already.
--
-- Both stay SECURITY DEFINER with a fixed search_path and return the same
-- public fields as before; no policy changes.
DROP FUNCTION IF EXISTS public_accountant_listings();
--> statement-breakpoint
CREATE FUNCTION public_accountant_listings()
RETURNS TABLE (
  id uuid,
  display_name text,
  bio text,
  regions varchar[],
  remote boolean,
  services varchar[],
  languages varchar[],
  price_hint text,
  contact_email text,
  website text,
  profile_slug text,
  approved_at timestamp with time zone,
  country char(2)
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT l.id, l.display_name, l.bio, l.regions, l.remote, l.services, l.languages, l.price_hint,
         l.contact_email, l.website,
         CASE WHEN (t.public_profile->>'enabled')::boolean IS TRUE THEN lower(t.public_profile->>'slug') END,
         l.reviewed_at,
         t.country
  FROM accountant_listings l
  JOIN tenants t ON t.id = l.tenant_id
  WHERE l.status = 'approved'
    AND t.suspended_at IS NULL
  ORDER BY l.reviewed_at DESC NULLS LAST
  LIMIT 500;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public_accountant_listings() FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'faktur_app') THEN
    GRANT EXECUTE ON FUNCTION public_accountant_listings() TO faktur_app;
  END IF;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public_directory_profiles()
RETURNS TABLE (
  slug text,
  company_name text,
  tagline text,
  trade text,
  town text,
  city text,
  country varchar(2),
  has_logo boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT lower(t.public_profile->>'slug'),
         t.company_name,
         left(nullif(btrim(t.public_profile->>'tagline'), ''), 120),
         t.public_profile->'directory'->>'trade',
         lower(nullif(btrim(t.public_profile->'directory'->>'town'), '')),
         CASE WHEN coalesce((t.public_profile->'show'->>'address')::boolean, true) THEN t.address_city END,
         t.address_country,
         t.logo_data IS NOT NULL AND coalesce((t.public_profile->'show'->>'logo')::boolean, true)
  FROM tenants t
  WHERE (t.public_profile->>'enabled')::boolean IS TRUE
    AND (t.public_profile->'directory'->>'enabled')::boolean IS TRUE
    AND t.public_profile->>'slug' IS NOT NULL
    AND t.public_profile->'directory'->>'trade' IS NOT NULL
    AND t.suspended_at IS NULL
    AND NOT t.is_demo
  ORDER BY t.company_name
  LIMIT 5000;
$$;
