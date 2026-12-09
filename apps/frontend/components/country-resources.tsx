'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight, ChevronDown, MapPin } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useMarketingCountry, useServerCountryResources } from '@/components/marketing-country';
import { Link } from '@/i18n/navigation';
import { splitByMarket } from '@/lib/market-hubs';
import { isHomeMarket } from '@/lib/resource-scope';
import { cn } from '@/lib/utils';

/**
 * The resource hubs (glossary, guides, blog, calculators) and the Resources
 * menu are written for Czech and Slovak businesses. A visitor whose country
 * (the header picker, else the CDN guess, else the locale's default) is
 * another one gets the pages about their own country first, and the Czech
 * and Slovak material folded away under a label that says whose rules it is.
 *
 * The server HTML is already in the visitor's country (lib/market-variant.ts),
 * so a crawler on /en from the US gets the folded view. The Czech and Slovak
 * material stays in the DOM inside the `<details>`, so it is still indexed
 * and the structured data still matches the page. The links about the
 * visitor's own country come with the page too (the marketing layout).
 */

export interface CountryResources {
  country: string | null;
  name: string | null;
  inText: string | null;
  links: { href: string; label: string }[];
}

// One request per country and language, shared by the menu and the page during the visit.
const cache = new Map<string, Promise<CountryResources | null>>();

function loadResources(country: string, locale: string): Promise<CountryResources | null> {
  const key = `${country}:${locale}`;
  let hit = cache.get(key);
  if (!hit) {
    hit = fetch(`/api/public/country-resources?country=${encodeURIComponent(country)}&locale=${encodeURIComponent(locale)}`)
      .then((res) => (res.ok ? (res.json() as Promise<CountryResources>) : null))
      .catch(() => null);
    cache.set(key, hit);
  }
  return hit;
}

/** The visitor's country when it is outside Czechia and Slovakia; null while unknown or at home. */
export function useAbroadCountry(): string | null {
  // 'CZ' only stands in outside the public pages (the 404 page), which show the home view.
  const { chosen } = useMarketingCountry('CZ');
  return chosen && !isHomeMarket(chosen) ? chosen : null;
}

/**
 * The abroad visitor's country and its pages, or null (at home, unknown, or
 * no page about it). The server renders them with the page; only a country
 * picked in the browser since is fetched.
 */
export function useCountryResources(): CountryResources | null {
  const abroad = useAbroadCountry();
  const locale = useLocale();
  const server = useServerCountryResources(abroad);
  const [data, setData] = useState<CountryResources | null>(null);
  useEffect(() => {
    if (!abroad || server) {
      setData(null);
      return;
    }
    let live = true;
    loadResources(abroad, locale).then((r) => live && setData(r?.country === abroad ? r : null));
    return () => {
      live = false;
    };
  }, [abroad, locale, server]);
  return server ?? data;
}

/** `home` for Czech and Slovak visitors, `abroad` for everyone else. */
export function ByVisitorMarket({ home, abroad }: { home: ReactNode; abroad: ReactNode }) {
  return <>{useAbroadCountry() ? abroad : home}</>;
}

/**
 * A list of countries in the visitor's order. `items` come from the server
 * CZ and SK first, the rest by name, and Czech and Slovak visitors keep that.
 * Anyone else gets their own country first and every other one by name
 * (`byName`, the codes sorted on the server, where the names are). Only the
 * order changes, so every item is in the HTML either way.
 */
export function VisitorCountryFirst({ items, byName }: { items: { code: string; node: ReactNode }[]; byName: string[] }) {
  const abroad = useAbroadCountry();
  if (!abroad) return <>{items.map((i) => i.node)}</>;
  const rank = (code: string) => (code === abroad ? -1 : byName.indexOf(code));
  return <>{[...items].sort((a, b) => rank(a.code) - rank(b.code)).map((i) => i.node)}</>;
}

/**
 * A lead for the abroad visitor that names their country: `withCountry`
 * carries a literal `{country}` the name goes into ("Guides for a business
 * in the United States"). `neutral` is for a country without pages of its
 * own, `home` for Czech and Slovak visitors.
 */
export function VisitorCountryText({ home, withCountry, neutral }: { home: ReactNode; withCountry: string; neutral: string }) {
  const abroad = useAbroadCountry();
  const data = useCountryResources();
  if (!abroad) return <>{home}</>;
  return <>{data?.inText ? withCountry.replace('{country}', data.inText) : neutral}</>;
}

/**
 * Czech and Slovak material: shown as it is at home, folded into a labelled
 * `<details>` for a visitor from elsewhere. The content stays in the page
 * either way, so links and structured data keep matching what is there.
 */
export function HomeMarketSection({ label, count, children, className }: { label: string; count?: number; children: ReactNode; className?: string }) {
  const abroad = useAbroadCountry();
  if (!abroad) return <>{children}</>;
  // data-other-countries: scripts/sweep-home-market-text.mjs skips what is folded in here.
  return (
    <details data-other-countries className={cn('group mt-10 rounded-xl border border-border bg-card', className)}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 font-semibold sm:p-5 [&::-webkit-details-marker]:hidden">
        <span>
          {label}
          {count != null && <span className="ml-2 text-sm font-normal text-muted-foreground">{count}</span>}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="border-t border-border px-4 pb-5 sm:px-5 [&>*:first-child]:mt-5">{children}</div>
    </details>
  );
}

/**
 * A hub's list for the visitor (lib/market-hubs.ts splitByMarket): at home
 * every item in its usual order; abroad the items for anywhere, then the
 * Czech and Slovak ones folded into HomeMarketSection under `foldLabel`.
 * The server renders each item's content, this only places it.
 */
export function MarketSplitList({
  items,
  listClassName,
  foldLabel
}: {
  items: { id: string; homeMarket: boolean; node: ReactNode }[];
  listClassName: string;
  foldLabel: string;
}) {
  const abroad = useAbroadCountry();
  const { primary, other } = splitByMarket(items, (i) => i.homeMarket, abroad);
  const list = (part: typeof items) => (
    <ul className={listClassName}>
      {part.map((i) => (
        <li key={i.id}>{i.node}</li>
      ))}
    </ul>
  );
  return (
    <>
      {primary.length > 0 && list(primary)}
      {other.length > 0 && (
        <HomeMarketSection label={foldLabel} count={other.length}>
          {list(other)}
        </HomeMarketSection>
      )}
    </>
  );
}

/** "For <country>": the pages about the abroad visitor's country. Nothing at home or when there are none. */
export function CountryResourcesBox({ className }: { className?: string }) {
  const t = useTranslations('countryResources');
  const data = useCountryResources();
  if (!data?.links.length) return null;
  return (
    <nav aria-label={t('boxTitle', { country: data.inText ?? '' })} className={cn('rounded-xl border border-primary/30 bg-primary/5 p-4 sm:p-5', className)}>
      <h2 className="flex items-center gap-2 font-bold">
        <MapPin className="h-4 w-4 text-primary" aria-hidden="true" />
        {t('boxTitle', { country: data.inText ?? '' })}
      </h2>
      <ul className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {data.links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
              {l.label}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * Under the lead of a page about Czech or Slovak rules (a glossary term, a
 * blog post, a Czech VAT guide): says so to a visitor from elsewhere, with a
 * link to the overview of their own country when there is one.
 */
export function HomeMarketNote({ className }: { className?: string }) {
  const t = useTranslations('countryResources');
  const abroad = useAbroadCountry();
  const data = useCountryResources();
  if (!abroad) return null;
  const first = data?.links[0];
  return (
    <div role="note" className={cn('flex gap-2.5 rounded-xl border border-primary/30 bg-primary/5 p-3.5 text-sm leading-relaxed', className)}>
      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      <div className="min-w-0">
        {t('note')}{' '}
        {first && (
          <Link href={first.href} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
            {first.label}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        )}
      </div>
    </div>
  );
}
