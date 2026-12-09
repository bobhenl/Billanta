-- Settings → Country and documents: country-dependent features a company
-- switches on or off itself (payment QR, the "not a VAT payer" line, the
-- e-invoice attached to e-mails, Czech and Slovak apps, the default company
-- register). The country pack decides while a key is missing, so existing
-- companies keep exactly what they had. A column on tenants, so the
-- existing tenant RLS policy covers it; issued invoices keep the values of
-- their seller snapshot (party-snapshot.ts), not these.
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "country_prefs" jsonb DEFAULT '{}'::jsonb NOT NULL;
