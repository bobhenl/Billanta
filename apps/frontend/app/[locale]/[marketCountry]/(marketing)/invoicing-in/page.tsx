import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { countryInvoiceSample, countryPack, type Region } from '@faktur/cz-compliance';
import { Link } from '@/i18n/navigation';
import { CountryResourcesBox } from '@/components/country-resources';
import { FaqList, faqLd } from '@/components/segment-page';
import { intlLocale } from '@/i18n/locales';
import { landingPath } from '@/lib/country-links';
import { landingCountries } from '@/lib/open-countries';
import { jsonLd, publicPageMetadata, webPageLd } from '@/lib/seo';
import { countryName } from '@/lib/tool-countries';

/**
 * "Invoicing by country": every /invoicing-in/<code> page this deployment
 * serves, grouped by region, one line per country from its pack (the tax,
 * its rates, the currency). The list is landingCountries(), the same check
 * the country route and the sitemap use, so the hub never links a closed
 * country. With no country open there is nothing to list: 404, and the
 * sitemap leaves it out on the same test.
 * No breadcrumb: Home > this page is two rungs (components/breadcrumbs.tsx).
 * A short FAQ at the end (FAQPage = the visible entries); its country list
 * is the same rows as the page.
 */

// EXTRA_COUNTRIES is read at runtime, like the country pages.
export const dynamic = 'force-dynamic';

const PATH = '/invoicing-in';
const REGIONS: readonly Region[] = ['eu', 'europe', 'americas', 'apac', 'mena'];
const isoToday = () => new Date().toISOString().slice(0, 10);
const contentLang = (locale: string) => (locale === 'cs' || locale === 'sk' ? locale : 'en');

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (landingCountries().length === 0) return {};
  const t = await getTranslations({ locale, namespace: 'countryHub' });
  return publicPageMetadata({ locale, path: PATH, title: t('metaTitle'), description: t('lead') });
}

export default async function InvoicingByCountry({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const codes = landingCountries();
  if (codes.length === 0) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('countryHub');
  const tl = await getTranslations('countryLanding');
  const ts = await getTranslations('countrySample');
  const today = isoToday();
  const pct = new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: 3 });

  const rows = codes.flatMap((code) => {
    const pack = countryPack(code);
    const sample = countryInvoiceSample(code, today, contentLang(locale));
    if (!pack || !sample) return [];
    const tax = sample.taxName ?? ts('taxFallback');
    const rates =
      sample.taxKind === 'none'
        ? tl('noTax')
        : sample.rates.length
          ? `${tax} ${sample.rates.map((r) => `${pct.format(r)} %`).join(', ')}`
          : `${tax}: ${tl('noNationalRate')}`;
    return [{ code, region: pack.region, name: countryName(code, intlLocale(locale)), line: t('line', { rates, currency: sample.currency }) }];
  });
  const groups = REGIONS.map((region) => ({
    region,
    countries: rows.filter((r) => r.region === region).sort((a, b) => a.name.localeCompare(b.name, intlLocale(locale)))
  })).filter((g) => g.countries.length > 0);
  const names = [...rows].sort((a, b) => a.name.localeCompare(b.name, intlLocale(locale))).map((r) => r.name);
  const faq = (['countries', 'differ', 'filing', 'sources'] as const).map((k) => ({ q: t(`faq.${k}Q`), a: t(`faq.${k}A`, { names: names.join(', ') }) }));

  return (
    <div className="container max-w-4xl py-12 sm:py-16">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(webPageLd(locale, PATH, 'CollectionPage', t('title'), t('lead')))} />
      {/* Exactly the entries of the FaqList below. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(faqLd(faq))} />
      <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{t('title')}</h1>
      <p className="mt-3 max-w-2xl text-muted-foreground sm:text-lg">{t('lead')}</p>
      {/* The visitor's own country first, when it is one of these. */}
      <CountryResourcesBox className="mt-8" />

      {groups.map((g) => (
        <section key={g.region} className="mt-10" aria-labelledby={`r-${g.region}`}>
          <h2 id={`r-${g.region}`} className="text-xl font-bold tracking-tight">
            {t(`region.${g.region}`)}
          </h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {g.countries.map((c) => (
              <li key={c.code}>
                <Link href={landingPath(c.code)} className="block h-full rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40">
                  <span className="font-semibold">{tl('title', { country: c.name })}</span>
                  <span className="mt-1 block text-sm text-muted-foreground">{c.line}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <FaqList title={t('faqTitle')} faq={faq} />

      <p className="mt-12 text-sm text-muted-foreground">{t('note')}</p>
    </div>
  );
}
