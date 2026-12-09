import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { ChipRow, chipClass } from '@/components/chip-row';
import { CountrySections, SectionOnly } from '@/components/directory-country';
import { DirectoryCountryLinks, directorySections } from '@/components/directory-country-links';
import { DirectoryJoin } from '@/components/directory-join';
import { DirectoryListings, directoryItemListLd } from '@/components/directory-listings';
import { fetchDirectory, isThin, townsOf } from '@/lib/business-directory';
import { countryParam, groupBySection, sectionOf } from '@/lib/directory-country';
import { municipalityLocale } from '@/lib/municipalities';
import { pricingCountries } from '@/lib/pricing-caps';
import { DIRECTORY_TRADES, isDirectoryTrade } from '@/lib/business-presets';
import { breadcrumbLd, jsonLd, publicPageMetadata } from '@/lib/seo';
import { SITE_NAME } from '@/lib/site';

type Props = { params: Promise<{ locale: string; trade: string }>; searchParams: Promise<{ country?: string }> };

export const revalidate = 300;

export function generateStaticParams() {
  return DIRECTORY_TRADES.map((trade) => ({ trade }));
}

// No `dynamicParams = false`: with the memory cacheHandler a cold cache made Next
// answer every prerendered slug with a cached 404. Unknown slugs hit notFound() below.

const listingsOf = async (trade: string) => (await fetchDirectory()).filter((l) => l.trade === trade);

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale, trade } = await params;
  const { country } = await searchParams;
  if (!isDirectoryTrade(trade)) return {};
  const t = await getTranslations({ locale, namespace: 'businessDirectory' });
  const label = t(`trades.${trade}`);
  const metadata = publicPageMetadata({ locale, path: `/directory/${trade}`, title: t('tradeSeoTitle', { trade: label }), description: t(`tradeIntro.${trade}`) });
  const other = Boolean(countryParam(country, pricingCountries(locale).countries));
  return other || isThin(await listingsOf(trade)) ? { ...metadata, robots: { index: false, follow: true } } : metadata;
}

/** One trade of the business directory, e.g. /directory/it, in the visitor's country (or `?country=`). */
export default async function DirectoryTradePage({ params, searchParams }: Props) {
  const { locale, trade } = await params;
  if (!isDirectoryTrade(trade)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('businessDirectory');
  const tradeLabel = (k: string) => t(`trades.${k}`);
  const label = tradeLabel(trade);
  const listings = await listingsOf(trade);
  const towns = townsOf(listings).slice(0, 20);
  const path = `/directory/${trade}`;
  const { sections, names, open } = await directorySections(locale);
  const chosen = countryParam((await searchParams).country, open);
  const { defaultCountry } = pricingCountries(locale);
  const bySection = groupBySection(listings);
  const counts = Object.fromEntries(Object.entries(bySection).map(([code, items]) => [code, items.length]));
  // The same in every country variant: the locale's default country.
  const ldListings = bySection[sectionOf(defaultCountry)] ?? [];

  return (
    <section className="container max-w-5xl py-12 sm:py-16">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(breadcrumbLd(locale, [[SITE_NAME, '/'], [t('title'), '/directory'], [label, path]]))} />
      {!chosen && !isThin(ldListings) && (
        <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(directoryItemListLd(label, path, locale, ldListings, tradeLabel))} />
      )}
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link href="/directory" className="hover:text-foreground">
          {t('title')}
        </Link>
        <span className="mx-2">/</span>
        <span className="text-foreground">{label}</span>
      </nav>
      <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-4xl">{label}</h1>
      <p className="mt-3 max-w-2xl text-muted-foreground sm:text-lg">{t(`tradeIntro.${trade}`)}</p>
      <DirectoryCountryLinks path={path} defaultCountry={defaultCountry} chosen={chosen} sections={sections} names={names} counts={counts} />

      <CountrySections
        defaultCountry={defaultCountry}
        chosen={chosen}
        names={names}
        sections={Object.fromEntries(
          Object.entries(bySection).map(([code, items]) => [
            code,
            <div key={code}>
              <p className="mt-6 text-sm text-muted-foreground">{t('count', { n: items.length })}</p>
              <div className="mt-3">
                <DirectoryListings listings={items} locale={locale} tradeLabel={tradeLabel} />
              </div>
            </div>
          ])
        )}
        emptyText={t.raw('abroad.emptyTrade') as string}
        emptyTextFor={{ CZ: t('emptyTrade') }}
      />

      {towns.length > 0 && (
        <SectionOnly section="CZ" defaultCountry={defaultCountry} chosen={chosen}>
          <h2 className="mt-10 text-lg font-bold tracking-tight">{t('tradeTowns', { trade: label })}</h2>
          <ChipRow label={t('tradeTowns', { trade: label })} className="mt-3">
            {towns.map(({ municipality: m }) => (
              <li key={m.slug}>
                <Link href={`/directory/town/${m.slug}`} locale={municipalityLocale(m)} className={chipClass}>
                  {m.name}
                </Link>
              </li>
            ))}
          </ChipRow>
        </SectionOnly>
      )}

      <h2 className="mt-10 text-lg font-bold tracking-tight">{t('otherTrades')}</h2>
      <ChipRow label={t('otherTrades')} className="mt-3">
        {DIRECTORY_TRADES.filter((k) => k !== trade).map((k) => (
          <li key={k}>
            <Link href={`/directory/${k}`} className={chipClass}>
              {tradeLabel(k)}
            </Link>
          </li>
        ))}
      </ChipRow>

      <DirectoryJoin />
    </section>
  );
}
