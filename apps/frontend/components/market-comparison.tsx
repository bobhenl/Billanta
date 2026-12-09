'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { ChipRow, chipClass } from '@/components/chip-row';
import { Link } from '@/i18n/navigation';
import { intlLocale } from '@/i18n/locales';
import { loadMarket } from '@/lib/competitor-markets';
import { localLocaleOf, marketBrandPages, marketSlug, marketText, teaserRows } from '@/lib/competitor-markets/select';
import type { CompetitorMarket, MarketRow, MarketText } from '@/lib/competitor-markets/types';
import { SITE_NAME } from '@/lib/site';
import { cn } from '@/lib/utils';

/**
 * The table of one competitor market (lib/competitor-markets/<cc>.ts), in
 * the same look as the CZ/SK table on /compare. A client module because
 * /compare, the homepage and /pricing pick the market in the browser from
 * the visitor's country; the /compare/<cc> pages render the same components
 * on the server with the market passed in, so both read the same cells.
 */

/** Resolves a market's texts for the page's locale (see marketText). */
export function useMarketText(market: CompetitorMarket) {
  const locale = useLocale();
  const local = localLocaleOf(market);
  return (text: MarketText) => marketText(text, locale, local);
}

export function useCountryName() {
  const intl = intlLocale(useLocale());
  return (code: string) => new Intl.DisplayNames([intl], { type: 'region' }).of(code) ?? code;
}

/** "October 2026"; mid-month so no time zone tips it into the previous month. */
function useComparedAt(market: CompetitorMarket) {
  const intl = intlLocale(useLocale());
  return new Intl.DateTimeFormat(intl, { month: 'long', year: 'numeric' }).format(new Date(`${market.comparedAt}-15T12:00:00Z`));
}

/** Columns in the file's order, Billanta first. */
export function marketColumns(market: CompetitorMarket): { key: string; name: string }[] {
  return [{ key: 'billanta', name: SITE_NAME }, ...market.brands.map((b) => ({ key: b.key, name: b.name }))];
}

export function MarketTable({
  market,
  rows = market.rows,
  only,
  caption,
  className
}: {
  market: CompetitorMarket;
  rows?: MarketRow[];
  /** Brand keys to show next to Billanta (a brand page shows one). */
  only?: string[];
  caption: string;
  className?: string;
}) {
  const t = useTranslations('comparePage');
  const text = useMarketText(market);
  const columns = marketColumns(market).filter((c) => c.key === 'billanta' || !only || only.includes(c.key));
  const narrow = columns.length <= 3;
  return (
    <div className={className}>
      {/* Phones: one card per row instead of a table that scrolls sideways. */}
      <div className={cn('space-y-3', narrow ? 'hidden' : 'sm:hidden')}>
        {rows.map((row) => (
          <div key={row.key} className="rounded-xl border border-border bg-card p-3">
            <h3 className="text-sm font-bold">{text(row.label)}</h3>
            <dl className="mt-2 space-y-1 text-[13px]">
              {columns.map((b) => {
                const good = row.good.includes(b.key);
                return (
                  <div key={b.key} className={`flex justify-between gap-3 rounded px-1.5 py-0.5 ${b.key === 'billanta' ? 'bg-primary/5' : ''}`}>
                    <dt className={b.key === 'billanta' ? 'font-bold text-primary' : 'text-muted-foreground'}>{b.name}</dt>
                    <dd className={`flex items-center gap-1 text-right ${good ? 'font-medium' : 'text-muted-foreground'}`}>
                      {good && <Check className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />}
                      {text(row.cells[b.key]!)}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </div>
        ))}
      </div>

      <div className={cn('overflow-x-auto rounded-xl border border-border bg-card', narrow ? 'block' : 'hidden sm:block')}>
        <table className={cn('w-full border-collapse text-[13px]', narrow ? 'table-fixed break-words' : 'min-w-[860px]')}>
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className={cn('px-3 py-2.5 text-left font-semibold text-muted-foreground', narrow ? 'w-[30%]' : 'w-40')}>
                {t('feature')}
              </th>
              {columns.map((b) => (
                <th key={b.key} scope="col" className={`px-3 py-2.5 text-left font-bold ${b.key === 'billanta' ? 'bg-primary/5 text-primary' : ''}`}>
                  {b.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="border-b border-border align-top last:border-0">
                <th scope="row" className="px-3 py-2.5 text-left font-semibold">
                  {text(row.label)}
                </th>
                {columns.map((b) => {
                  const good = row.good.includes(b.key);
                  return (
                    <td key={b.key} className={`px-3 py-2.5 ${b.key === 'billanta' ? 'bg-primary/5' : ''} ${good ? '' : 'text-muted-foreground'}`}>
                      <span className="flex gap-1.5">
                        {good && <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />}
                        <span className={good ? 'font-medium text-foreground' : ''}>{text(row.cells[b.key]!)}</span>
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Notes, the date the price lists were read, the disclaimer and every source page, under a market table. */
export function MarketFootnotes({ market, only }: { market: CompetitorMarket; only?: string[] }) {
  const t = useTranslations('comparePage');
  const text = useMarketText(market);
  const country = useCountryName()(market.country);
  const date = useComparedAt(market);
  const brands = market.brands.filter((b) => !only || only.includes(b.key));
  return (
    <>
      {market.notes?.length ? (
        <ul className="mt-3 max-w-3xl list-disc space-y-1 pl-5 text-xs text-muted-foreground">
          {market.notes.map((n) => (
            <li key={n.en}>{text(n)}</li>
          ))}
        </ul>
      ) : null}
      <p className="mt-3 text-xs font-semibold text-foreground">{t('verified', { date })}</p>
      <p className="mt-1 max-w-3xl text-xs text-muted-foreground">
        {t('notStated')}. {t('market.disclaimer', { country, date, currency: market.currency })}
      </p>
      <details className="mt-2 max-w-3xl text-xs text-muted-foreground">
        <summary className="cursor-pointer font-semibold hover:text-foreground">{t('market.sourcesTitle')}</summary>
        <ul className="mt-2 space-y-1.5">
          {brands.map((b) => (
            <li key={b.key}>
              <span className="font-semibold text-foreground">{b.name}:</span>{' '}
              {[...new Set([b.pricingUrl, ...b.sources])].map((url, i) => (
                <span key={url}>
                  {i > 0 && ', '}
                  {/* Plain citations, not endorsements: nofollow. */}
                  <a href={url} rel="nofollow noopener noreferrer" target="_blank" className="break-all underline hover:text-foreground">
                    {url.replace(/^https?:\/\//, '').replace(/\/$/, '')}
                  </a>
                </span>
              ))}
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}

/** Chips to each brand's own page; none for a market too small to have them (marketBrandPages). */
export function MarketBrandChips({ market, className }: { market: CompetitorMarket; className?: string }) {
  const t = useTranslations('comparePage.brand');
  const brands = marketBrandPages(market);
  if (!brands.length) return null;
  return (
    <ChipRow label={t('othersTitle')} className={className}>
      {brands.map((b) => (
        <li key={b.key} className="shrink-0">
          <Link href={`/compare/${marketSlug(market.country)}/${b.key}`} className={chipClass}>
            {t('versus', { brand: b.name })}
          </Link>
        </li>
      ))}
    </ChipRow>
  );
}

/** The market of `country`, loaded in the browser; null while loading or when the file is missing or broken. */
function useLoadedMarket(country: string): CompetitorMarket | null {
  const [market, setMarket] = useState<CompetitorMarket | null>(null);
  useEffect(() => {
    let live = true;
    setMarket(null);
    loadMarket(country)
      .then((m) => live && setMarket(m))
      // A broken file already fails the build; here the section just stays empty.
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [country]);
  return market;
}

const linkClass = 'inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline';

function Loading({ country }: { country: string }) {
  const t = useTranslations('comparePage.market');
  const name = useCountryName()(country);
  return (
    <p className="mt-8 min-h-[12rem] text-sm text-muted-foreground" aria-busy="true">
      {t('loading', { country: name })}
    </p>
  );
}

/** /compare for a visitor from a country with a market file: that country's table in place of the CZ/SK one. */
export function MarketSection({ country }: { country: string }) {
  const t = useTranslations('comparePage.market');
  const market = useLoadedMarket(country);
  const name = useCountryName()(country);
  if (!market) return <Loading country={country} />;
  return (
    <div className="mt-8">
      <h2 className="text-2xl font-extrabold tracking-tight">{t('title', { country: name })}</h2>
      <p className="mt-2 max-w-2xl text-muted-foreground">{t('lead', { country: name })}</p>
      <MarketBrandChips market={market} className="mt-5" />
      <MarketTable market={market} caption={t('title', { country: name })} className="mt-6" />
      <MarketFootnotes market={market} />
      <Link href={`/compare/${marketSlug(country)}`} className={cn(linkClass, 'mt-5')}>
        {t('fullLink', { country: name })}
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </div>
  );
}

/** The homepage teaser for a visitor from a country with a market file: its first rows and a link to the rest. */
export function MarketTeaser({ country }: { country: string }) {
  const t = useTranslations('comparePage.market');
  const market = useLoadedMarket(country);
  const name = useCountryName()(country);
  // Nothing until the file is in: the teaser is an extra, not worth a loading line on the homepage.
  if (!market) return null;
  return (
    <section id="compare" className="scroll-mt-16 border-b border-border py-12 sm:py-16">
      <div className="container">
        <h2 className="text-3xl font-extrabold tracking-tight">{t('title', { country: name })}</h2>
        <p className="mt-3 max-w-2xl text-muted-foreground">{t('lead', { country: name })}</p>
        <MarketTable market={market} rows={teaserRows(market)} caption={t('title', { country: name })} className="mt-8" />
        <MarketFootnotes market={market} />
        <Link href={`/compare/${marketSlug(country)}`} className={cn(linkClass, 'mt-6')}>
          {t('fullLink', { country: name })}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
