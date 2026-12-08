'use client';

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronDown, MapPin } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { intlLocale } from '@/i18n/locales';
import { COUNTRY_EVENT, resolveMarketingCountry } from '@/lib/marketing-country';
import { readPublicCountry, writePublicCountry } from '@/lib/public-country';
import { cn } from '@/lib/utils';

type CountryContext = {
  /** Null until the browser knows: the server-rendered page shows the locale's default until then. */
  country: string | null;
  countries: string[];
  pick: (code: string) => void;
};

const Ctx = createContext<CountryContext>({ country: null, countries: [], pick: () => {} });

/**
 * The country the public pages describe (lib/marketing-country.ts). The pages
 * stay static and render the locale's default country, which is what crawlers
 * and the structured data get. In the browser this asks the server once for
 * the open countries and a guess from the CDN header, applies the visitor's
 * own pick on top, and the country-aware parts re-render.
 */
export function MarketingCountryProvider({ children }: { children: ReactNode }) {
  const locale = useLocale();
  const [countries, setCountries] = useState<string[]>([]);
  const [country, setCountry] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    fetch(`/api/public/country-context?locale=${encodeURIComponent(locale)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { countries: string[]; localeDefault: string; guess: string | null } | null) => {
        if (!live || !data) return;
        setCountries(data.countries);
        setCountry(
          resolveMarketingCountry({ cookie: readPublicCountry(), header: data.guess, localeDefault: data.localeDefault, supported: data.countries })
            .country
        );
      })
      // Offline or blocked: the page keeps the locale's default and the picker stays hidden.
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [locale]);

  // A pick on /pricing or in the guest invoice form moves the header too.
  useEffect(() => {
    const follow = (event: Event) => {
      const code = (event as CustomEvent<string>).detail;
      setCountry((current) => (countries.includes(code) ? code : current));
    };
    window.addEventListener(COUNTRY_EVENT, follow);
    return () => window.removeEventListener(COUNTRY_EVENT, follow);
  }, [countries]);

  const value = useMemo<CountryContext>(() => ({ country, countries, pick: (code) => writePublicCountry(code) }), [country, countries]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** The country to show, falling back to what the server rendered with, so hydration never mismatches. */
export function useMarketingCountry(serverDefault: string): { country: string; pick: (code: string) => void; chosen: string | null } {
  const { country, pick } = useContext(Ctx);
  return { country: country ?? serverDefault, pick, chosen: country };
}

/**
 * Header dropdown next to the language switcher, in the same `<details>` style.
 * Rendered only once the open countries are known, since the static HTML
 * cannot know them; a fixed-width slot keeps the header from shifting.
 */
export function CountryPicker({ className, align = 'right' }: { className?: string; align?: 'left' | 'right' }) {
  const t = useTranslations('marketing.countryPicker');
  const locale = useLocale();
  const { country, countries, pick } = useContext(Ctx);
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

  const names = useMemo(() => new Intl.DisplayNames([intlLocale(locale)], { type: 'region' }), [locale]);
  const sorted = useMemo(
    () => [...countries].sort((a, b) => (names.of(a) ?? a).localeCompare(names.of(b) ?? b, intlLocale(locale))),
    [countries, names, locale]
  );

  if (!country || countries.length < 2) return <span className={cn('hidden w-[3.25rem] shrink-0 sm:block', className)} aria-hidden="true" />;

  return (
    <details ref={ref} data-menu className={cn('group relative shrink-0', className)}>
      <summary
        title={t('label')}
        className="flex h-9 cursor-pointer list-none items-center gap-1 rounded-full px-2 text-xs font-bold uppercase tracking-wide text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground group-open:bg-secondary group-open:text-foreground sm:px-2.5 [&::-webkit-details-marker]:hidden"
      >
        <MapPin className="h-4 w-4" aria-hidden="true" />
        {/* Hidden text instead of aria-label, so the spoken name still contains the visible code (WCAG 2.5.3). */}
        <span className="sr-only normal-case">{t('label')}: </span>
        {country}
        <span className="sr-only normal-case"> ({names.of(country) ?? country})</span>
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
          {sorted.map((code) => {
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
                    {names.of(code) ?? code}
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
