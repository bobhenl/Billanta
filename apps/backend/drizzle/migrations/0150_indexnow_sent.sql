-- IndexNow (src/indexnow/): the sitemap URLs already reported to
-- api.indexnow.org and the lastmod each had then, so a run sends only URLs
-- that are new to the sitemap or whose lastmod moved. Global table (no
-- tenant_id, no RLS): only the cron reads and writes it, and it holds
-- nothing but public URLs. Numbered 0150 because 0148 and 0149 are taken on
-- other branches.
CREATE TABLE IF NOT EXISTS "indexnow_sent" (
  "url" text PRIMARY KEY,
  "lastmod" text,
  "sent_at" timestamp with time zone NOT NULL DEFAULT now()
);
