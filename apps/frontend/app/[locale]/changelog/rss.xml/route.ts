import { getTranslations } from 'next-intl/server';
import { routing } from '@/i18n/routing';
import { fetchChangelog, fetchChangelogLayout } from '@/lib/changelog';
import { entryHref } from '@/lib/changelog-pages';
import { SITE_NAME, SITE_URL } from '@/lib/site';

export const revalidate = 300;

const escapeXml = (s: string) =>
  s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!);

/** Plain-text summary of a Markdown body for the feed's <description>. */
function summary(body: string): string {
  const text = body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#+\s*/gm, '')
    .replace(/[*_`>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > 400 ? `${text.slice(0, 397).replace(/\s+\S*$/, '')}…` : text;
}

/**
 * RSS 2.0 feed of the changelog in one UI language (the newest 50 entries,
 * with the same Czech / Slovak / English fallback as the page). Outside the
 * middleware (the path has a dot), so the locale is checked here.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!(routing.locales as readonly string[]).includes(locale)) return new Response('Not found', { status: 404 });
  const t = await getTranslations({ locale, namespace: 'changelog' });
  const [all, { layout }] = await Promise.all([fetchChangelog(locale), fetchChangelogLayout()]);
  const entries = all.slice(0, 50);
  const page = `${SITE_URL}/${locale}/changelog`;
  const items = entries
    .map((e) => {
      // The entry's anchor on the page that shows it in full; there is no page per entry any more.
      const url = `${SITE_URL}/${locale}${entryHref(layout, e.seriesKey) ?? `/changelog#${e.seriesKey}`}`;
      return [
        '<item>',
        `<title>${escapeXml(e.title)}</title>`,
        `<link>${escapeXml(url)}</link>`,
        `<guid isPermaLink="false">${escapeXml(`${SITE_URL}/changelog/${e.seriesKey}`)}</guid>`,
        `<category>${escapeXml(t(`kind.${e.kind}`))}</category>`,
        `<pubDate>${new Date(e.publishedAt).toUTCString()}</pubDate>`,
        `<description>${escapeXml(summary(e.body))}</description>`,
        '</item>'
      ].join('');
    })
    .join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>${escapeXml(`${t('title')} · ${SITE_NAME}`)}</title>
<link>${escapeXml(page)}</link>
<atom:link href="${escapeXml(`${page}/rss.xml`)}" rel="self" type="application/rss+xml"/>
<description>${escapeXml(t('lead'))}</description>
<language>${locale}</language>
${entries[0] ? `<lastBuildDate>${new Date(entries[0].publishedAt).toUTCString()}</lastBuildDate>\n` : ''}${items}
</channel>
</rss>
`;
  return new Response(xml, { headers: { 'content-type': 'application/rss+xml; charset=utf-8' } });
}
