import type { Metadata } from 'next';
import { Building2, Globe, Languages, Mail, MapPin, Wallet } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { ClosingCta, SectionTitle } from '@/components/audience-page';
import { CountrySections } from '@/components/directory-country';
import { DirectoryCountryLinks, directorySections } from '@/components/directory-country-links';
import { CountryOnly } from '@/components/marketing-country-gate';
import { FaqList, faqEntries, faqLd } from '@/components/segment-page';
import { Link } from '@/i18n/navigation';
import { countryParam, groupBySection, sectionOf } from '@/lib/directory-country';
import { templateLawCountry } from '@/lib/marketing-copy';
import { ACCOUNTANT_SEATS } from '@/lib/plans';
import { pricingCountries } from '@/lib/pricing-caps';
import { buttonClass, inputClass } from '@/lib/ui-classes';
import {
  fetchAccountants,
  isRegion,
  isService,
  LISTING_REGIONS,
  LISTING_SERVICES,
  type PublicAccountant
} from '@/lib/accountant-directory';
import { jsonLd, publicPageMetadata } from '@/lib/seo';
import { profileUrl, SITE_NAME, SITE_URL } from '@/lib/site';
import { AccountantRegionFilter } from './region-filter';

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ region?: string; service?: string; country?: string }>;
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale } = await params;
  const { region, service, country } = await searchParams;
  const t = await getTranslations({ locale, namespace: 'accountantDirectory' });
  const metadata = publicPageMetadata({ locale, path: '/accountants', title: t('seoTitle'), description: t('lead') });
  // A filtered view (a kraj, a service or another country) is a permutation
  // of the same list: crawlable so the listings are reachable, but only the
  // unfiltered page is indexed. The canonical stays the unfiltered URL.
  const filtered = isRegion(region) || isService(service) || Boolean(countryParam(country, pricingCountries(locale).countries));
  return filtered ? { ...metadata, robots: { index: false, follow: true } } : metadata;
}

const href = (website: string) => (/^https?:\/\//i.test(website) ? website : `https://${website}`);

/**
 * "Sháníte účetní?": accountants from the partner programme who opted in
 * and were approved by a platform admin (backend accountant-directory).
 * Filters are a plain GET form, so every view is a shareable link that
 * works without JavaScript. Outbound links are user-supplied, hence
 * `nofollow ugc`; they are not partner links and are not counted.
 *
 * Listings come from every country. The page shows the visitor's country
 * (Czechia and Slovakia together), and `?country=XX` links reach the rest.
 */
export default async function AccountantsDirectoryPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const query = await searchParams;
  const region = isRegion(query.region) ? query.region : undefined;
  const service = isService(query.service) ? query.service : undefined;
  const { sections: sectionCodes, names, open } = await directorySections(locale);
  const chosen = countryParam(query.country, open);
  const filtered = Boolean(region || service);
  const t = await getTranslations('accountantDirectory');
  const tFaq = await getTranslations('pageFaq');
  const faq = faqEntries(tFaq, 'accountants', { seats: ACCOUNTANT_SEATS });
  const listings = await fetchAccountants({ region, service });
  const bySection = groupBySection(listings);
  const counts = Object.fromEntries(Object.entries(bySection).map(([code, items]) => [code, items.length]));
  const { defaultCountry } = pricingCountries(locale);

  const countries = new Intl.DisplayNames([locale], { type: 'region' });
  const subject = encodeURIComponent(t('emailSubject', { site: SITE_NAME }));

  // Structured data only for the indexed, unfiltered page, only the fields
  // each card shows, and only the listings of the locale's default country:
  // the same in every country variant, and what the default variant shows.
  const ldListings = bySection[sectionOf(defaultCountry)] ?? [];
  const itemList =
    !filtered && !chosen && ldListings.length > 0
      ? {
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          name: t('title'),
          url: `${SITE_URL}/${locale}/accountants`,
          itemListElement: ldListings.map((a, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            item: {
              '@type': 'AccountingService',
              name: a.name,
              ...(a.bio ? { description: a.bio } : {}),
              ...(a.regions.length ? { areaServed: a.regions.map((r) => t(`regions.${r}`)) } : {}),
              knowsLanguage: a.languages,
              ...(a.priceHint ? { priceRange: a.priceHint } : {}),
              ...(a.website ? { url: href(a.website) } : {})
            }
          }))
        }
      : null;

  return (
    <section className="container max-w-5xl py-10 sm:py-14">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(itemList ? [itemList, faqLd(faq)] : faqLd(faq))} />
      <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{t('title')}</h1>
      <CountryOnly
        countries={['CZ', 'SK']}
        defaultCountry={templateLawCountry(locale)}
        otherwise={<p className="mt-3 max-w-2xl text-muted-foreground sm:text-lg">{t('abroad.lead')}</p>}
      >
        <p className="mt-3 max-w-2xl text-muted-foreground sm:text-lg">{t('lead')}</p>
      </CountryOnly>

      <DirectoryCountryLinks path="/accountants" defaultCountry={defaultCountry} chosen={chosen} sections={sectionCodes} names={names} counts={counts} />

      <form method="get" aria-label={t('filters.label')} className="mt-4 flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-end [&>label]:flex-1">
        {chosen && <input type="hidden" name="country" value={chosen} />}
        <AccountantRegionFilter
          defaultCountry={templateLawCountry(locale)}
          selected={region}
          label={t('filters.region')}
          anyRegion={t('filters.anyRegion')}
          groups={(['CZ', 'SK'] as const).map((country) => ({
            country,
            name: countries.of(country) ?? country,
            regions: LISTING_REGIONS.filter((r) => r.startsWith(country)).map((r) => ({ value: r, label: t(`regions.${r}`) }))
          }))}
        />
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          {t('filters.service')}
          <select name="service" defaultValue={service ?? ''} className={inputClass}>
            <option value="">{t('filters.anyService')}</option>
            {LISTING_SERVICES.map((s) => (
              <option key={s} value={s}>
                {t(`services.${s}`)}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className={buttonClass.secondary}>
            {t('filters.apply')}
          </button>
          {filtered && (
            <Link href="/accountants" className="text-sm font-semibold text-primary hover:underline">
              {t('filters.reset')}
            </Link>
          )}
        </div>
      </form>

      <CountrySections
        defaultCountry={defaultCountry}
        chosen={chosen}
        names={names}
        sections={Object.fromEntries(
          Object.entries(bySection).map(([code, items]) => [
            code,
            <div key={code}>
              <p className="mt-6 text-sm text-muted-foreground">{t('count', { n: items.length })}</p>
              <ul className="mt-3 grid gap-4 sm:grid-cols-2">
                {items.map((a) => (
                  <AccountantCard key={a.id} a={a} locale={locale} subject={subject} />
                ))}
              </ul>
            </div>
          ])
        )}
        emptyText={filtered ? t('empty') : (t.raw('abroad.empty') as string)}
        emptyTextFor={filtered ? {} : { CZ: t('emptyAll') }}
        emptyAction={
          filtered ? null : (
            <Link href="/for-accountants" className="mt-3 inline-block font-semibold text-primary hover:underline">
              {t('abroad.emptyCta')}
            </Link>
          )
        }
      />

      <SectionTitle title={t('howTitle')} lead={t('howBody')} />

      <div className="mx-auto max-w-3xl">
        <FaqList title={tFaq('title')} faq={faq} />
      </div>

      <ClosingCta title={t('joinTitle')} body={t('joinBody')} primary={{ href: '/for-accountants', label: t('joinCta') }} />
    </section>
  );
}

async function AccountantCard({ a, locale, subject }: { a: PublicAccountant; locale: string; subject: string }) {
  const t = await getTranslations('accountantDirectory');
  const names = new Intl.DisplayNames([locale], { type: 'language' });
  const languageName = (code: string) => names.of(code) ?? code;
  const row = 'flex items-start gap-2 text-sm';
  const icon = 'mt-0.5 h-4 w-4 shrink-0 text-primary';
  const places = [...a.regions.map((r) => t(`regions.${r}`)), ...(a.remote ? [t('remote')] : [])];
  return (
    <li className="flex flex-col rounded-xl border border-border bg-card p-5">
      <h2 className="text-lg font-bold">{a.name}</h2>
      {a.bio && <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{a.bio}</p>}
      <ul className="mt-3 flex flex-wrap gap-1.5">
        {a.services.map((s) => (
          <li key={s} className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
            {t(`services.${s}`)}
          </li>
        ))}
      </ul>
      <div className="mt-4 space-y-2">
        {places.length > 0 && (
          <p className={row}>
            <MapPin className={icon} aria-hidden="true" />
            <span>{places.join(', ')}</span>
          </p>
        )}
        {a.languages.length > 0 && (
          <p className={row}>
            <Languages className={icon} aria-label={t('languages')} />
            <span>{a.languages.map(languageName).join(', ')}</span>
          </p>
        )}
        {a.priceHint && (
          <p className={row}>
            <Wallet className={icon} aria-label={t('price')} />
            <span>{a.priceHint}</span>
          </p>
        )}
      </div>
      <div className="mt-auto flex flex-wrap gap-2 pt-5">
        {a.contactEmail && (
          <a href={`mailto:${a.contactEmail}?subject=${subject}`} className={buttonClass.primary}>
            <Mail className="h-4 w-4" aria-hidden="true" />
            {t('contact')}
          </a>
        )}
        {a.website && (
          <a href={href(a.website)} target="_blank" rel="nofollow ugc noopener" className={buttonClass.secondary}>
            <Globe className="h-4 w-4" aria-hidden="true" />
            {t('website')}
          </a>
        )}
        {a.profileSlug && (
          <a href={profileUrl(a.profileSlug, locale)} className={buttonClass.secondary}>
            <Building2 className="h-4 w-4" aria-hidden="true" />
            {t('profile')}
          </a>
        )}
      </div>
    </li>
  );
}
