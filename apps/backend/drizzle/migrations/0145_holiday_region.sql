-- German and Swiss holidays are mostly set by the Land / canton, so a company
-- in Bayern or Genève lost working days in due dates and the tax calendar.
-- The company now picks its region (ISO 3166-2, e.g. DE-BY, CH-GE); null
-- keeps the national holidays. The backend checks the code against the
-- country pack's holidayRegions. tenants already has RLS, nothing to add.
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "holiday_region" varchar(6);
