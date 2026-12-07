import { sitemapShardUrls } from '../sitemap';

/**
 * Sitemap index at `/sitemap.xml`. Next 15 serves the shards at
 * `/sitemap/<id>.xml` but nothing here, and `/sitemap.xml` is the first URL
 * people (and Search Console) try. Listing the same shards robots.txt names
 * keeps one submitted URL enough to find every page.
 */
export const revalidate = 3600;

export function GET(): Response {
  const body =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    sitemapShardUrls()
      .map((url) => `  <sitemap><loc>${url}</loc></sitemap>`)
      .join('\n') +
    '\n</sitemapindex>\n';
  return new Response(body, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' }
  });
}
