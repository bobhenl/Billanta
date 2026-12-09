'use client';

import { useEffect, useRef } from 'react';
import { ChevronDown } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useAbroadCountry, useCountryResources } from '@/components/country-resources';
import { Link, usePathname } from '@/i18n/navigation';

/**
 * One header dropdown for the secondary public pages (FAQ, calculators,
 * guides, comparison), so the navbar keeps three items instead of growing.
 * Same `<details>` pattern as LanguageSwitcher: the links stay in the DOM
 * and crawlable while closed, and it works without JavaScript. Script only
 * closes it on outside click, Escape and navigation.
 */
export interface NavMenuItem {
  href: string;
  label: string;
  hint?: string;
  /** Czech / Slovak material: left out for a visitor from another country (components/country-resources.tsx). */
  homeOnly?: boolean;
  /** The hint for a visitor from another country. */
  abroadHint?: string;
  /**
   * For a visitor from another country: when one of the pages about their
   * country lives under this path (`/guides/` for the crypto tax page), its
   * title is the hint instead of abroadHint.
   */
  ownHintUnder?: string;
}

/**
 * With `countryItem`, a visitor from outside CZ / SK gets the overview of
 * their own country at the top instead of the Czech and Slovak items. The
 * server HTML already has the visitor's country; the links about it load in
 * the browser.
 */
export function MarketingNavMenu({ label, items, countryItem = false }: { label: string; items: NavMenuItem[]; countryItem?: boolean }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();
  const locale = useLocale();
  const tCountry = useTranslations('countryResources');
  const abroad = useAbroadCountry() != null && countryItem;
  const ownLinks = useCountryResources()?.links ?? [];
  const own = ownLinks[0];
  const ownHint = (prefix: string | undefined) => (prefix ? ownLinks.find((l) => l.href.startsWith(prefix))?.label : undefined);
  const shown = abroad
    ? [
        ...(own ? [{ href: own.href, label: own.label, hint: tCountry('menuHint') }] : []),
        ...items.filter((i) => !i.homeOnly).map((i) => ({ ...i, hint: ownHint(i.ownHintUnder) ?? i.abroadHint ?? i.hint }))
      ]
    : items;

  useEffect(() => {
    ref.current?.removeAttribute('open');
  }, [pathname, locale]);

  useEffect(() => {
    const close = (event: Event) => {
      const el = ref.current;
      if (!el?.open) return;
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !el.contains(event.target as Node)) {
        el.removeAttribute('open');
      }
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, []);

  return (
    <details ref={ref} data-menu className="group relative">
      <summary className="flex cursor-pointer list-none items-center gap-1 rounded-full px-3 py-1.5 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground group-open:text-foreground [&::-webkit-details-marker]:hidden">
        {label}
        <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <ul className="absolute left-0 top-full z-50 mt-1.5 w-64 rounded-lg border border-border bg-card p-1 shadow-lg">
        {shown.map((item) => (
          <li key={item.href}>
            <Link href={item.href} className="block rounded-md px-2.5 py-2 text-sm transition-colors hover:bg-secondary">
              <span className="block font-semibold text-foreground">{item.label}</span>
              {item.hint && <span className="block text-xs text-muted-foreground">{item.hint}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}
