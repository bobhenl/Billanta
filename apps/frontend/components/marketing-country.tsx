'use client';

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronDown, MapPin } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { intlLocale } from '@/i18n/locales';
import type { CountryResourcesData } from '@/lib/country-links';
import { COUNTRY_EVENT, sortByName } from '@/lib/marketing-country';
import { readPublicCountry, writePublicCountry } from '@/lib/public-country';
import { cn } from '@/lib/utils';

type CountryContext = {
  /** Null outside the public pages (the 404 page draws the header without the provider). */
  country: string | null;
  countries: string[];
  /** Region names from the server, so the picker's text cannot differ from the HTML (ICU versions disagree). */
  names: Record<string, string>;
  pick: (code: string) => void;
  /** The pages about the country the server rendered for (none at home), so the first HTML already lists them. */
  resources: CountryResourcesData | null;
};

const Ctx = createContext<CountryContext>({ country: null, countries: [], names: {}, pick: () => {}, resources: null });

/**
 * The country the public pages describe (lib/marketing-country.ts). The
 * middleware picks it per request (lib/market-variant.ts) and the layout
 * passes it in, so the server-rendered HTML is already in the visitor's
 * country and nothing switches on load. A pick in the picker sets the cookie
 * and re-renders here at once; the next page the browser loads comes from
 * the server in the picked country.
 *
 * The list of open countries is refreshed once from the server, since a
 * page cached at build time may predate a country being opened.
 */
export function MarketingCountryProvider({
  initialCountry,
  initialCountries,
  names: initialNames,
  resources = null,
  children
}: {
  initialCountry: string;
  initialCountries: string[];
  names: Record<string, string>;
  resources?: CountryResourcesData | null;
  children: ReactNode;
}) {
  const locale = useLocale();
  const [countries, setCountries] = useState<string[]>(initialCountries);
  const [names, setNames] = useState<Record<string, string>>(initialNames);
  const [country, setCountry] = useState<string>(initialCountry);

  // A client-side navigation can bring a layout rendered for another country (a pick made since).
  useEffect(() => setCountry(initialCountry), [initialCountry]);

  useEffect(() => {
    let live = true;
    fetch(`/api/public/country-context?locale=${encodeURIComponent(locale)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { countries: string[] } | null) => {
        if (!live || !data) return;
        const display = new Intl.DisplayNames([intlLocale(locale)], { type: 'region' });
        const named = Object.fromEntries(data.countries.map((c) => [c, initialNames[c] ?? display.of(c) ?? c]));
        setNames(named);
        setCountries(sortByName(data.countries, named, locale));
        // The middleware applied the cookie already; this only catches a page from a stale cache.
        const own = readPublicCountry();
        if (own && own !== initialCountry && data.countries.includes(own)) setCountry(own);
      })
      // Offline or blocked: the server's list stays.
      .catch(() => {});
    return () => {
      live = false;
    };
    // initialNames is a fresh object on every render of the layout; the locale and country decide.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale, initialCountry]);

  // A pick on /pricing or in the guest invoice form moves the header too.
  useEffect(() => {
    const follow = (event: Event) => {
      const code = (event as CustomEvent<string>).detail;
      setCountry((current) => (countries.includes(code) ? code : current));
    };
    window.addEventListener(COUNTRY_EVENT, follow);
    return () => window.removeEventListener(COUNTRY_EVENT, follow);
  }, [countries]);

  const value = useMemo<CountryContext>(
    () => ({ country, countries, names, pick: (code) => writePublicCountry(code), resources }),
    [country, countries, names, resources]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** The pages about `country` the server rendered, or null when they are about another one (a pick made since). */
export function useServerCountryResources(country: string | null): CountryResourcesData | null {
  const { resources } = useContext(Ctx);
  return country && resources?.country === country ? resources : null;
}

/**
 * The country to show. Inside the public pages that is the server's choice
 * from the first render on; `serverDefault` only serves a component used
 * outside them. `chosen` is the same country, or null outside the provider.
 */
export function useMarketingCountry(serverDefault: string): { country: string; pick: (code: string) => void; chosen: string | null } {
  const { country, pick } = useContext(Ctx);
  return { country: country ?? serverDefault, pick, chosen: country };
}

/**
 * Header dropdown next to the language switcher, in the same `<details>` style.
 * The list and its names come from the server in the page's own order, so
 * the HTML and the browser agree; a fixed-width slot stands in where there
 * is nothing to pick (one country, or the 404 page outside the provider).
 */
export function CountryPicker({ className, align = 'right' }: { className?: string; align?: 'left' | 'right' }) {
  const t = useTranslations('marketing.countryPicker');
  const locale = useLocale();
  const { country, countries, names, pick } = useContext(Ctx);
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const close = (event: Event) => {
      const el = ref.current;
      if (!el?.open) return;
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !el.contains(event.target as Node)) el.removeAttribute('open');
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, []);


  if (!country || countries.length < 2) return <span className={cn('hidden w-[3.25rem] shrink-0 sm:block', className)} aria-hidden="true" />;

  return (
    <details ref={ref} data-menu data-country-picker className={cn('group relative shrink-0', className)}>
      <summary
        title={t('label')}
        className="flex h-9 cursor-pointer list-none items-center gap-1 rounded-full px-2 text-xs font-bold uppercase tracking-wide text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground group-open:bg-secondary group-open:text-foreground sm:px-2.5 [&::-webkit-details-marker]:hidden"
      >
        <MapPin className="h-4 w-4" aria-hidden="true" />
        {/* Hidden text instead of aria-label, so the spoken name still contains the visible code (WCAG 2.5.3). */}
        <span className="sr-only normal-case">{t('label')}: </span>
        {country}
        <span className="sr-only normal-case"> ({names[country] ?? country})</span>
        <ChevronDown className="hidden h-3.5 w-3.5 transition-transform group-open:rotate-180 sm:block" aria-hidden="true" />
      </summary>
      <div
        className={cn(
          'absolute top-full z-50 mt-1.5 w-64 max-w-[calc(100vw-1.5rem)] rounded-lg border border-border bg-card p-1 shadow-lg',
          align === 'right' ? 'right-0' : 'left-0'
        )}
      >
        <p className="px-2.5 pb-1.5 pt-2 text-xs text-muted-foreground">{t('hint')}</p>
        <ul className="max-h-[60vh] overflow-y-auto">
          {countries.map((code) => {
            const active = code === country;
            return (
              <li key={code}>
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    pick(code);
                    ref.current?.removeAttribute('open');
                  }}
                  className={cn(
                    'flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left text-sm transition-colors hover:bg-secondary',
                    active ? 'font-semibold text-foreground' : 'text-muted-foreground'
                  )}
                >
                  <span className="flex items-center gap-2">
                    <span className="w-5 text-[11px] font-bold uppercase text-muted-foreground">{code}</span>
                    {names[code] ?? code}
                  </span>
                  {active && <Check className="h-4 w-4 text-primary" aria-hidden="true" />}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </details>
  );
}
