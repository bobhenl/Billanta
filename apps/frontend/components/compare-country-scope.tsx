'use client';

import type { ReactNode } from 'react';
import { ArrowRight, ChevronDown, MapPin } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useMarketingCountry } from '@/components/marketing-country';
import { Link } from '@/i18n/navigation';
import { intlLocale } from '@/i18n/locales';
import { MarketSection, MarketTeaser } from '@/components/market-comparison';
import { compareLocaleFor, COMPARED_COUNTRIES } from '@/lib/competitors';
import { hasMarket } from '@/lib/competitor-markets';
import { marketSlug } from '@/lib/competitor-markets/select';
import { cn } from '@/lib/utils';

/**
 * The competitor comparison only covers the countries whose apps and price
 * lists we read (COMPARED_COUNTRIES in lib/competitors.ts). A visitor from
 * anywhere else is not shown Czech and Slovak apps as if they were their
 * options. Every part here takes the page's market country as the server
 * default, so the static HTML (and what crawlers index) is the comparison
 * itself and hydration never mismatches; the browser switches afterwards.
 */

function useNames() {
  const intl = intlLocale(useLocale());
  const names = new Intl.DisplayNames([intl], { type: 'region' });
  const name = (code: string) => names.of(code) ?? code;
  const list = (codes: readonly string[]) => new Intl.ListFormat(intl, { type: 'conjunction' }).format(codes.map(name));
  return { name, list };
}

const linkClass = 'inline-flex items-center gap-1 font-medium text-primary hover:underline';

function Note({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn('flex gap-2.5 rounded-xl border border-primary/30 bg-primary/5 p-3.5 text-sm leading-relaxed', className)}
      role="note"
    >
      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

const inCompared = (country: string) => COMPARED_COUNTRIES.includes(country);

/** Renders the comparison for a visitor from a compared country, nothing for anyone else (the homepage teaser, the /pricing link). */
export function ComparedCountriesOnly({ marketCountry, children }: { marketCountry: string; children: ReactNode }) {
  const { country } = useMarketingCountry(marketCountry);
  return inCompared(country) ? <>{children}</> : null;
}

/** The /pricing link to /compare: for any visitor whose country has a comparison, CZ/SK or a market file. */
export function ComparisonAvailableOnly({ marketCountry, children }: { marketCountry: string; children: ReactNode }) {
  const { country } = useMarketingCountry(marketCountry);
  return inCompared(country) || hasMarket(country) ? <>{children}</> : null;
}

/** The homepage teaser: the CZ/SK one (children), the visitor's market's own, or nothing. */
export function CompareTeaserForCountry({ marketCountry, children }: { marketCountry: string; children: ReactNode }) {
  const { country } = useMarketingCountry(marketCountry);
  if (inCompared(country)) return <>{children}</>;
  return hasMarket(country) ? <MarketTeaser country={country} /> : null;
}

/**
 * /compare: the table for a visitor from a compared country. Anyone else
 * reads why it is not about them and where their own prices are, with the
 * table folded below instead of removed, so the page says the same thing to
 * every reader and crawler.
 */
export function CompareForCountry({ marketCountry, children }: { marketCountry: string; children: ReactNode }) {
  const t = useTranslations('comparePage.countryScope');
  const { country } = useMarketingCountry(marketCountry);
  const { name, list } = useNames();
  if (inCompared(country)) return <>{children}</>;
  const markets = list(COMPARED_COUNTRIES);
  // A country with its own market file gets its own table; the CZ/SK one stays folded below, as under the note.
  if (hasMarket(country)) {
    return (
      <>
        <MarketSection country={country} />
        <details className="group mt-10">
          <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
            <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden="true" />
            {t('showTable', { markets })}
          </summary>
          {children}
        </details>
      </>
    );
  }
  return (
    <>
      <div className="mt-8 max-w-3xl rounded-2xl border border-primary/30 bg-primary/5 p-5 sm:p-6">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <MapPin className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          {t('title', { country: name(country) })}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t('body', { country: name(country), markets })}</p>
        <ul className="mt-4 flex flex-col gap-2 text-sm sm:flex-row sm:flex-wrap sm:gap-x-6">
          <li>
            <Link href="/pricing" className={linkClass}>
              {t('pricingLink', { country: name(country) })}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </li>
          <li>
            <Link href={`/create-invoice?country=${country}`} className={linkClass}>
              {t('invoiceLink', { country: name(country) })}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </li>
          <li>
            <Link href="/features" className={linkClass}>
              {t('featuresLink')}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </li>
        </ul>
      </div>
      <details className="group mt-6">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
          <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden="true" />
          {t('showTable', { markets })}
        </summary>
        {children}
      </details>
    </>
  );
}

/**
 * /compare/<brand>: a visitor from a country the comparison does not cover
 * is told whom it is written for. An app that also sells elsewhere (Billdu)
 * is not called local; the note says the figures are its CZ/SK ones.
 */
export function CompareBrandCountryNote({
  marketCountry,
  brand,
  countries,
  international,
  className
}: {
  marketCountry: string;
  brand: string;
  countries: string[];
  international: boolean;
  className?: string;
}) {
  const t = useTranslations('comparePage.countryScope');
  const locale = useLocale();
  const { country } = useMarketingCountry(marketCountry);
  const { name, list } = useNames();
  if (countries.includes(country)) return null;
  // A Czech visitor on a Slovak-only app's page: the comparison of their own market exists, maybe in the other language.
  const compareLocale = compareLocaleFor(country, locale);
  return (
    <Note className={className}>
      {t(international ? 'brandInternational' : 'brandLocal', {
        brand,
        countries: list(countries)
      })}{' '}
      {compareLocale || hasMarket(country) ? (
        <Link
          href={compareLocale ? '/compare' : `/compare/${marketSlug(country)}`}
          locale={compareLocale ?? undefined}
          className={linkClass}
        >
          {t('marketLink', { country: name(country) })}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      ) : (
        <Link href="/pricing" className={linkClass}>
          {t('pricingLink', { country: name(country) })}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      )}
    </Note>
  );
}

/**
 * /switch/<brand> and the /switch hub: the export guides are for Czech and
 * Slovak apps (except the international ones), so a visitor from elsewhere
 * is pointed at the spreadsheet import. A Czech company may well come from a
 * Slovak app, so CZ and SK visitors never see it.
 */
export function SwitchCountryNote({
  marketCountry,
  brand,
  international = false,
  className
}: {
  marketCountry: string;
  brand?: { name: string; countries: string[] };
  international?: boolean;
  className?: string;
}) {
  const t = useTranslations('switchPage.countryScope');
  const { country } = useMarketingCountry(marketCountry);
  const { list } = useNames();
  if (inCompared(country) || international) return null;
  return (
    <Note className={className}>
      {brand ? t('brand', { brand: brand.name, countries: list(brand.countries) }) : t('hub', { markets: list(COMPARED_COUNTRIES) })}{' '}
      <Link href="/features/switch-from-another-app" className={linkClass}>
        {t('importLink')}
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    </Note>
  );
}
