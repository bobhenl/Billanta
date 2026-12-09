-- Classroom mode for schools outside Czechia and Slovakia. A school from an
-- open pack country (EXTRA_COUNTRIES, checked in the API) has no registry
-- lookup: it may give its own official ID, which can be longer than an IČO,
-- or none at all. The unique (country, ico) index stays: Postgres treats
-- NULLs as distinct, so ID-less schools each get their own row, and staff
-- review every one of them. CZ / SK rows are not touched.
ALTER TABLE "classroom_schools" DROP CONSTRAINT IF EXISTS "classroom_schools_country_check";
--> statement-breakpoint
ALTER TABLE "classroom_schools" ADD CONSTRAINT "classroom_schools_country_check" CHECK ("country" ~ '^[A-Z]{2}$');
--> statement-breakpoint
ALTER TABLE "classroom_schools" ALTER COLUMN "ico" TYPE varchar(40);
--> statement-breakpoint
ALTER TABLE "classroom_schools" ALTER COLUMN "ico" DROP NOT NULL;
--> statement-breakpoint
-- IČO stays mandatory at home; only a school abroad may come without an ID.
ALTER TABLE "classroom_schools" DROP CONSTRAINT IF EXISTS "classroom_schools_ico_check";
--> statement-breakpoint
ALTER TABLE "classroom_schools" ADD CONSTRAINT "classroom_schools_ico_check" CHECK ("ico" IS NOT NULL OR "country" NOT IN ('CZ', 'SK'));
