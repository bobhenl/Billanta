import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ArrowRight, ExternalLink } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { countryPack } from '@faktur/cz-compliance';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { CountryMoreLinks } from '@/components/public-tools/country-more-links';
import { Link, permanentRedirect } from '@/i18n/navigation';
import { intlLocale } from '@/i18n/locales';
import { cityFacts, cityLocale, cityPath, getForeignCity, isIndexedForeignCity, isServedForeignCity, nearbyCities } from '@/lib/cities/foreign-cities';
import { CITY_MODULES } from '@/lib/cities/regions';
import type { ForeignCity } from '@/lib/cities/types';
import { landingPath } from '@/lib/country-links';
import { jsonLd, publicPageMetadata, webPageLd } from '@/lib/seo';
import { SITE_NAME, SITE_URL } from '@/lib/site';
import { countryInText } from '@/lib/tool-countries';
import { buttonClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';

/**
 * "Invoicing in <city>" for the larger cities (GeoNames, over 100,000
 * people) of the open foreign countries. See lib/cities/foreign-cities.ts
 * for the three gates (served, home locale, indexed) and lib/cities/regions/
 * for the local facts and their official sources.
 *
 * Doorway-page risk, same reasoning as the CZ/SK town pages: the product
 * does not change per city. A page is indexed only with at least two
 * checked local facts, one of them about the city alone (a German city's
 * trade-tax multiplier); pages with state, canton or nation facts only would
 * be the same page for every city there, so they are served noindex for
 * visitors who land on them from the country page. The page
 * claims no local customers or presence and emits no LocalBusiness markup.
 *
 * One language per city, like the town pages: every other locale 308s to
 * it and gets no metadata, so crawlers cannot multiply the cities by the
 * locales into on-demand renders.
 *
 * Breadcrumb Home > Invoicing in <country> > <city>: three rungs, so the
 * row and the BreadcrumbList are both drawn (components/breadcrumbs.tsx).
 */
type Params = { locale: string; country: string; city: string };

// Nothing is built ahead: which countries are open is a runtime setting.
export function generateStaticParams() {
  return [];
}
export const dynamicParams = true;
// Daily: the holiday lists look a year ahead from today.
export const revalidate = 86400;

/** The city for the URL, only in its canonical spelling (lowercase country code) and only when served. */
function servedCity(segment: string, slug: string): ForeignCity | null {
  if (!/^[a-z]{2}$/.test(segment)) return null;
  const city = getForeignCity(segment, slug);
  return city && isServedForeignCity(city) ? city : null;
}

const isoToday = () => new Date().toISOString().slice(0, 10);
const countryName = (cc: string, locale: string) => new Intl.DisplayNames([intlLocale(locale)], { type: 'region' }).of(cc) ?? cc;

function vars(city: ForeignCity, locale: string) {
  const country = countryName(city.cc, locale);
  const region = CITY_MODULES[city.cc]?.regionName(city, locale) ?? country;
  // countryIn reads inside a sentence ("in the United States"); country is the bare name.
  return { city: city.name, country, countryIn: countryInText(city.cc, locale, country), region };
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale, country, city: slug } = await params;
  const city = servedCity(country, slug);
  // Other locales redirect, so they get no metadata (and no render work).
  if (!city || locale !== cityLocale(city)) return {};
  const t = await getTranslations({ locale, namespace: 'foreignCityPages' });
  const v = vars(city, locale);
  const path = cityPath(city);
  // Without local facts the page has no local rates to promise, so neither does its snippet.
  const description = t(cityFacts(city).length > 0 ? 'metaDescription' : 'metaDescriptionBasic', v);
  const metadata = publicPageMetadata({ locale, path, locales: [locale], title: t('metaTitle', v), description });
  // The page exists in one language only; no other locale is an alternate of it.
  const home = `${SITE_URL}/${locale}${path}`;
  const alternates = { ...metadata.alternates, languages: { [locale]: home, 'x-default': home } };
  // Same predicate as the sitemap (foreign-cities.ts): too few local facts means noindex.
  return isIndexedForeignCity(city) ? { ...metadata, alternates } : { ...metadata, alternates, robots: { index: false, follow: true } };
}

export default async function ForeignCityPage({ params }: { params: Promise<Params> }) {
  const { locale, country, city: slug } = await params;
  const city = servedCity(country, slug);
  if (!city) notFound();
  const home = cityLocale(city)!;
  if (locale !== home) permanentRedirect({ href: cityPath(city), locale: home });
  setRequestLocale(locale);

  const t = await getTranslations('foreignCityPages');
  const tLanding = await getTranslations('countryLanding');
  const tHub = await getTranslations('countryHub');
  const mod = CITY_MODULES[city.cc]!;
  const v = vars(city, locale);
  const path = cityPath(city);
  const facts = cityFacts(city, isoToday());
  const currency = countryPack(city.cc)?.currency;
  const landing = landingPath(city.cc);
  const nearby = nearbyCities(city);
  const regionName = mod.regionName(city, locale);
  const nf = new Intl.NumberFormat(intlLocale(locale));

  const glance: [string, string][] = [
    [t('population'), nf.format(city.pop)],
    ...(regionName ? [[mod.regionLabel(locale), regionName] as [string, string]] : []),
    [t('country'), v.country],
    ...(currency ? [[t('currency'), `${new Intl.DisplayNames([intlLocale(locale)], { type: 'currency' }).of(currency) ?? currency} (${currency})`] as [string, string]] : [])
  ];

  return (
    <div className="container max-w-4xl py-12 sm:py-16">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(webPageLd(locale, path, 'WebPage', t('heading', v), t('lead', v)))} />
      <Breadcrumbs
        locale={locale}
        label={tHub('breadcrumb')}
        crumbs={[
          [SITE_NAME, '/'],
          [tLanding('title', { country: v.countryIn }), landing],
          [city.name, path]
        ]}
      />
      <h1 className="mt-6 text-3xl font-extrabold tracking-tight sm:text-4xl">{t('heading', v)}</h1>
      <p className="mt-3 max-w-2xl text-muted-foreground sm:text-lg">{t('lead', v)}</p>

      <h2 className="mt-10 text-xl font-bold tracking-tight">{t('factsTitle', v)}</h2>
      <dl className="mt-4 divide-y divide-border rounded-xl border border-border bg-card text-sm">
        {glance.map(([k, val]) => (
          <div key={k} className="grid gap-1 px-4 py-3 sm:grid-cols-3">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="font-medium sm:col-span-2">{val}</dd>
          </div>
        ))}
      </dl>

      <h2 className="mt-10 text-xl font-bold tracking-tight">{t('localTitle', v)}</h2>
      {facts.length > 0 ? (
        <ul className="mt-4 space-y-3">
          {facts.map((f) => (
            <li key={f.id} className="rounded-xl border border-border bg-card p-4 text-sm">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">{t(f.scope === 'city' ? 'scopeCity' : 'scopeRegion', v)}</p>
              <p className="mt-1 font-semibold">{f.label}</p>
              <p className="mt-1">{f.value}</p>
              {f.note && <p className="mt-2 text-muted-foreground">{f.note}</p>}
              {f.source && (
                <p className="mt-2">
                  {t('source')}:{' '}
                  <a href={f.source.url} target="_blank" rel="noopener" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                    {f.source.title}
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </a>
                </p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm">{t('noLocalFacts', v)}</p>
      )}

      <h2 className="mt-12 text-xl font-bold tracking-tight">{t('countryTitle', v)}</h2>
      <p className="mt-2 text-sm leading-relaxed">
        {t('countryText', v)}{' '}
        <Link href={landing} className="font-medium text-primary hover:underline">
          {tLanding('title', { country: v.countryIn })} →
        </Link>
      </p>

      <h2 className="mt-12 text-xl font-bold tracking-tight">{t('billantaTitle')}</h2>
      <p className="mt-2 text-sm leading-relaxed">{t('billantaText', { ...v, currency: currency ?? '' })}</p>
      <Link href="/signup" className={cn(buttonClass.primary, 'mt-6 px-6 py-3')}>
        {t('cta')}
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>

      <div className="mt-12">
        <CountryMoreLinks code={city.cc} locale={locale} current={path} />
      </div>

      {nearby.length > 0 && (
        <section>
          <h2 className="mt-12 text-xl font-bold tracking-tight">{t('nearbyTitle', v)}</h2>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
            {nearby.map((c) => (
              <li key={c.id}>
                <Link href={cityPath(c)} locale={cityLocale(c)!} className="font-medium text-primary hover:underline">
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="mt-12 text-xs text-muted-foreground">
        {/* CC BY 4.0 asks for the source and the licence, both linked. */}
        {t('attribution', { geonames: 'GeoNames', license: 'CC BY 4.0' })
          .split(/(GeoNames|CC BY 4\.0)/)
          .map((part, i) =>
            part === 'GeoNames' ? (
              <a key={i} href="https://www.geonames.org/" target="_blank" rel="noopener" className="underline">
                GeoNames
              </a>
            ) : part === 'CC BY 4.0' ? (
              <a key={i} href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener" className="underline">
                CC BY 4.0
              </a>
            ) : (
              part
            )
          )}
      </p>
    </div>
  );
}
