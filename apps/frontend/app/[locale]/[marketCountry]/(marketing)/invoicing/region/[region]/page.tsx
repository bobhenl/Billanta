import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link, permanentRedirect } from '@/i18n/navigation';
import { getRegionGroups, regionAnchorId, type RegionGroup } from '@/lib/municipalities';
import { breadcrumbLd, jsonLd, publicPageMetadata, webPageLd } from '@/lib/seo';
import { SITE_NAME, SITE_URL } from '@/lib/site';

/**
 * Every municipality of one region, by district. The /invoicing hub used to
 * list all 6,151 Czech towns on one page: 3.5 MB of HTML, rendered in about
 * 3 s on every crawl (Dec 2026). The hub now shows the larger towns and links
 * here, so each town page is still two clicks from the hub.
 *
 * Town links are plain <a>, not the next-intl Link: a client component per
 * link put every href and class into the RSC payload a second time, and
 * these lists run to over a thousand links.
 */

export const revalidate = 2592000; // 30 days; the list only changes on redeploy.

type Params = { locale: string; region: string };

function findRegion(id: string): RegionGroup | undefined {
  return getRegionGroups().find((g) => regionAnchorId(g.country, g.region) === id);
}

const regionLocale = (group: RegionGroup) => (group.country === 'CZ' ? 'cs' : 'sk');

export function generateStaticParams() {
  return getRegionGroups().map((g) => ({ region: regionAnchorId(g.country, g.region) }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale, region } = await params;
  const group = findRegion(region);
  if (!group || locale !== regionLocale(group)) return {};
  const t = await getTranslations({ locale, namespace: 'municipalityPages' });
  const path = `/invoicing/region/${region}`;
  const metadata = publicPageMetadata({
    locale,
    path,
    title: t('regionTitle', { region: group.region }),
    description: t('regionLead', { count: group.municipalities.length })
  });
  // One language per region, like the town pages.
  const home = `${SITE_URL}/${locale}${path}`;
  return { ...metadata, alternates: { ...metadata.alternates, languages: { [locale]: home, 'x-default': home } } };
}

export default async function RegionPage({ params }: { params: Promise<Params> }) {
  const { locale, region } = await params;
  setRequestLocale(locale);
  const group = findRegion(region);
  if (!group) notFound();
  if (locale !== regionLocale(group)) {
    permanentRedirect({ href: `/invoicing/region/${region}`, locale: regionLocale(group) });
  }

  const t = await getTranslations('municipalityPages');
  const path = `/invoicing/region/${region}`;
  const title = t('regionTitle', { region: group.region });
  const districts = new Map<string, RegionGroup['municipalities'][number][]>();
  for (const m of group.municipalities) {
    const list = districts.get(m.district) ?? [];
    list.push(m);
    districts.set(m.district, list);
  }
  const sortedDistricts = [...districts.entries()].sort(([a], [b]) => a.localeCompare(b, locale));

  return (
    <section className="container py-12 sm:py-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLd([
          webPageLd(locale, path, 'CollectionPage', title, t('regionLead', { count: group.municipalities.length })),
          // Same three rungs as the visible trail below.
          breadcrumbLd(locale, [
            [SITE_NAME, '/'],
            [t('breadcrumbBrowse'), '/invoicing'],
            [group.region, path]
          ])
        ])}
      />
      <nav aria-label="breadcrumb" className="text-sm text-muted-foreground">
        <Link href="/" className="hover:text-foreground hover:underline">
          {SITE_NAME}
        </Link>
        {' › '}
        <Link href="/invoicing" className="hover:text-foreground hover:underline">
          {t('breadcrumbBrowse')}
        </Link>
        {' › '}
        <span className="text-foreground">{group.region}</span>
      </nav>
      <h1 className="mt-4 max-w-2xl text-3xl font-extrabold tracking-tight sm:text-4xl">{title}</h1>
      <p className="mt-3 max-w-2xl text-muted-foreground sm:text-lg">{t('regionLead', { count: group.municipalities.length })}</p>

      <div className="mt-10 grid gap-8 lg:grid-cols-2">
        {sortedDistricts.map(([district, towns]) => (
          <section key={district} className="rounded-xl border border-border bg-card p-5">
            <h2 className="font-bold">
              {t('districtLabel')} {district}{' '}
              <span className="font-normal text-muted-foreground">({towns.length})</span>
            </h2>
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-muted-foreground [&_a:hover]:text-foreground [&_a:hover]:underline">
              {towns.map((m) => (
                <li key={m.slug}>
                  <a href={`/${locale}/invoicing/${m.slug}`}>{m.name}</a>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <Link href="/invoicing" className="mt-10 inline-block text-sm font-medium text-primary hover:underline">
        {t('backToIndex')}
      </Link>
    </section>
  );
}
