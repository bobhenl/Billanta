-- Blog posts get the country they are about (ISO code), NULL for a post
-- that holds in every country. /blog lists the visitor's country and the
-- general posts first. Every post so far is about Czech or Slovak rules,
-- so existing rows are tagged by language (sk: SK, else CZ) once, when the
-- column is added; a re-run never retags a post an admin has changed since.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns WHERE table_name = 'blog_posts' AND column_name = 'country'
  ) THEN
    ALTER TABLE "blog_posts" ADD COLUMN "country" varchar(2);
    UPDATE "blog_posts" SET "country" = CASE WHEN "locale" = 'sk' THEN 'SK' ELSE 'CZ' END;
  END IF;
END $$;
--> statement-breakpoint
ALTER TABLE "blog_posts" DROP CONSTRAINT IF EXISTS "blog_posts_country_check";
--> statement-breakpoint
ALTER TABLE "blog_posts" ADD CONSTRAINT "blog_posts_country_check" CHECK ("country" IS NULL OR "country" ~ '^[A-Z]{2}$');
