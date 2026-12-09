import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { ChipRow, chipClass } from '@/components/chip-row';
import { CountrySections, SectionCount, SectionOnly } from '@/components/directory-country';
import { DirectoryCountryLinks, directorySections } from '@/components/directory-country-links';
import { DirectoryJoin } from '@/components/directory-join';
import { DirectoryListings, directoryItemListLd } from '@/components/directory-listings';
import { CountryOnly } from '@/components/marketing-country-gate';
import { fetchDirectory, isThin, townsOf } from '@/lib/business-directory';
import { countryParam, groupBySection, sectionOf } from '@/lib/directory-country';
import { templateLawCountry } from '@/lib/marketing-copy';
import { municipalityLocale } from '@/lib/municipalities';
import { DIRECTORY_TRADES } from '@/lib/business-presets';
import { pricingCountries } from '@/lib/pricing-caps';
import { breadcrumbLd, jsonLd, publicPageMetadata } from '@/lib/seo';
import { SITE_NAME } from '@/lib/site';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ country?: string }> };

// Five minutes, like the fetch: a withdrawn listing must not linger.
export const revalidate = 300;

/** Newest few on the hub; the full lists live on the trade and town pages. */
const HUB_LISTINGS = 12;

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale } = await params;
  const { country } = await searchParams;
  const t = await getTranslations({ locale, namespace: 'businessDirectory' });
  const metadata = publicPageMetadata({ locale, path: '/directory', title: t('seoTitle'), description: t('metaDescription', { site: SITE_NAME }) });
  // `?country=` views are crawlable for their links, but only the plain page is indexed.
  const other = Boolean(countryParam(country, pricingCountries(locale).countries));
  return other || isThin(await fetchDirectory()) ? { ...metadata, robots: { index: false, follow: true } } : metadata;
}

/**
 * "Katalog firem": Billanta users who listed their public profile
 * (Settings → Public profile → "Zobrazit v katalogu firem"). Strictly
 * opt-in; the backend returns only those profiles and only public fields.
 * Thin views (fewer than MIN_INDEXED_LISTINGS) stay crawlable but noindex.
 * Companies from every country; the page shows the visitor's country
 * (Czechia and Slovakia together, with their town pages) and links the rest.
 */
export default async function DirectoryHubPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('businessDirectory');
  const listings = await fetchDirectory();
  const { sections, names, open } = await directorySections(locale);
  const chosen = countryParam((await searchParams).country, open);
  const { defaultCountry } = pricingCountries(locale);
  const bySection = groupBySection(listings);
  const counts = Object.fromEntries(Object.entries(bySection).map(([code, items]) => [code, items.length]));
  const tradeLabel = (k: string) => t(`trades.${k}`);
  const towns = townsOf(listings).slice(0, 30);
  const tradeCounts: Record<string, Record<string, number>> = {};
  for (const l of listings) {
    const section = sectionOf(l.country);
    (tradeCounts[l.trade] ??= {})[section] = (tradeCounts[l.trade]?.[section] ?? 0) + 1;
  }
  // The same in every country variant: the locale's default country.
  const ldListings = (bySection[sectionOf(defaultCountry)] ?? []).slice(0, HUB_LISTINGS);

  return (
    <section className="container max-w-5xl py-12 sm:py-16">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(breadcrumbLd(locale, [[SITE_NAME, '/'], [t('title'), '/directory']]))} />
      {!chosen && !isThin(ldListings) && (
        <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(directoryItemListLd(t('title'), '/directory', locale, ldListings, tradeLabel))} />
      )}
      <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{t('title')}</h1>
      <CountryOnly
        countries={['CZ', 'SK']}
        defaultCountry={templateLawCountry(locale)}
        otherwise={<p className="mt-3 max-w-2xl text-muted-foreground sm:text-lg">{t('abroad.lead', { site: SITE_NAME })}</p>}
      >
        <p className="mt-3 max-w-2xl text-muted-foreground sm:text-lg">{t('lead', { site: SITE_NAME })}</p>
      </CountryOnly>

      <DirectoryCountryLinks path="/directory" defaultCountry={defaultCountry} chosen={chosen} sections={sections} names={names} counts={counts} />

      <h2 className="mt-10 text-lg font-bold tracking-tight">{t('byTrade')}</h2>
      <ChipRow label={t('byTrade')} className="mt-3">
        {DIRECTORY_TRADES.map((key) => (
          <li key={key}>
            <Link href={chosen ? { pathname: `/directory/${key}`, query: { country: chosen } } : `/directory/${key}`} className={chipClass}>
              {tradeLabel(key)}
              <SectionCount defaultCountry={defaultCountry} chosen={chosen} counts={tradeCounts[key] ?? {}} />
            </Link>
          </li>
        ))}
      </ChipRow>

      {towns.length > 0 && (
        <SectionOnly section="CZ" defaultCountry={defaultCountry} chosen={chosen}>
          <h2 className="mt-10 text-lg font-bold tracking-tight">{t('byTown')}</h2>
          <ChipRow label={t('byTown')} className="mt-3">
            {towns.map(({ municipality: m, count }) => (
              <li key={m.slug}>
                <Link href={`/directory/town/${m.slug}`} locale={municipalityLocale(m)} className={chipClass}>
                  {m.name}
                  <span className="text-xs text-muted-foreground">{count}</span>
                </Link>
              </li>
            ))}
          </ChipRow>
        </SectionOnly>
      )}

      <h2 className="mt-10 text-lg font-bold tracking-tight">{t('latest')}</h2>
      <div className="mt-3">
        <CountrySections
          defaultCountry={defaultCountry}
          chosen={chosen}
          names={names}
          sections={Object.fromEntries(
            Object.entries(bySection).map(([code, items]) => [
              code,
              <DirectoryListings key={code} listings={items.slice(0, HUB_LISTINGS)} locale={locale} tradeLabel={tradeLabel} />
            ])
          )}
          emptyText={t.raw('abroad.empty') as string}
          emptyTextFor={{ CZ: t('emptyAll') }}
        />
      </div>

      <DirectoryJoin />
    </section>
  );
}
