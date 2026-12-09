'use client';

import { useState } from 'react';
import { ChevronDown, Globe } from 'lucide-react';
import { useMarketingCountry } from '@/components/marketing-country';
import { Link } from '@/i18n/navigation';

export interface CountryToolsGroup {
  country: string;
  /** Named on the server: ICU versions disagree on some names, and the text would fail hydration. */
  name: string;
  links: { href: string; label: string; czechOnly: boolean }[];
}

/**
 * "Tools by country" as one country at a time: a select, by default the
 * visitor's country, and that country's links. Every group is in the HTML
 * and the others carry `hidden`, so crawlers and internal links still reach
 * every country's pages; the select only toggles which one shows.
 */
export function CountryToolsPicker({
  groups,
  defaultCountry,
  labels
}: {
  groups: CountryToolsGroup[];
  defaultCountry: string;
  labels: { country: string; choose: string };
}) {
  const { country } = useMarketingCountry(defaultCountry);
  const [picked, setPicked] = useState<string | null>(null);
  const fallback = groups.some((g) => g.country === country) ? country : '';
  const selected = picked ?? fallback;

  return (
    <>
      <label className="mt-5 inline-flex max-w-full items-center gap-2 text-sm">
        <Globe className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="sr-only">{labels.country}</span>
        <span className="relative max-w-full">
          <select
            className="min-h-10 w-full max-w-xs appearance-none truncate rounded-full border border-border bg-card py-1.5 pl-3 pr-8 text-sm font-semibold"
            value={selected}
            onChange={(e) => setPicked(e.target.value)}
          >
            {selected === '' && <option value="">{labels.choose}</option>}
            {groups.map((g) => (
              <option key={g.country} value={g.country}>
                {g.name}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        </span>
      </label>
      {/* data-country-picker: every country's links, which scripts/sweep-home-market-text.mjs skips. */}
      <div data-country-picker className="mt-4">
        {groups.map((g) => (
          <section key={g.country} hidden={g.country !== selected} aria-label={g.name}>
            <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
              {g.links.map((l) => (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    {...(l.czechOnly ? { locale: 'cs', hrefLang: 'cs' } : {})}
                    className="text-sm font-medium hover:text-primary hover:underline"
                  >
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
