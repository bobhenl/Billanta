'use client';

import { Link, usePathname } from '@/i18n/navigation';
import { useAbroadCountry, useCountryResources } from '@/components/country-resources';
import { ToolTabsStrip } from '@/components/public-tools/tool-tabs-strip';
import { sectionTabsFor, type SectionTab } from '@/lib/market-hubs';
import { cn } from '@/lib/utils';

type Tab = SectionTab & { label: string; abroadLabel?: string };

/**
 * The links of ToolTabs, picked for the visitor's country. The country and
 * its pages come with the first HTML (marketing layout), so the server
 * already renders the right row. A visitor from outside Czechia and
 * Slovakia gets the overview, the pages about their own country in this
 * section and the pages for anywhere; the Czech and Slovak tabs drop out
 * unless that is the page being read.
 */
export function ToolTabsRow({ kind, label, tabs, current }: { kind: 'calculators' | 'guides'; label: string; tabs: Tab[]; current: string | null }) {
  const pathname = usePathname();
  const abroad = useAbroadCountry();
  const own: Tab[] = (useCountryResources()?.links ?? [])
    .filter((l) => l.href.startsWith(`/${kind}/`))
    .map((l) => ({ href: l.href, slug: null, homeMarket: false, label: l.label }));
  const shown = sectionTabsFor(tabs, own, abroad, pathname);
  if (shown.length < 2) return null;
  // An own-country tab is matched by its path; the others by the slug the page passes, as before.
  const ownActive = own.some((o) => o.href === pathname);
  const isActive = (tab: Tab) => {
    if (tab.href === `/${kind}`) return current == null;
    if (own.some((o) => o.href === tab.href)) return tab.href === pathname;
    return !ownActive && tab.slug === current;
  };
  return (
    <ToolTabsStrip storageKey={kind} label={label} className="mb-5 max-w-full overflow-x-auto sm:mb-8 overscroll-x-contain [scrollbar-width:thin]">
      <ul className="flex w-max gap-1 rounded-xl border border-border bg-card p-1">
        {shown.map((tab) => {
          const active = isActive(tab);
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'block whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold transition-colors',
                  active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                )}
              >
                {(abroad && tab.abroadLabel) || tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </ToolTabsStrip>
  );
}
