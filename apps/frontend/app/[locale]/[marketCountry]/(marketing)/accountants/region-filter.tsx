'use client';

import { useMarketingCountry } from '@/components/marketing-country';
import { inputClass } from '@/lib/ui-classes';

type Group = { country: string; name: string; regions: { value: string; label: string }[] };

/**
 * The region filter of /accountants. Listings carry Czech and Slovak regions
 * only (backend accountant-directory/listing.ts), so a visitor from another
 * country gets no region filter at all instead of one that defaults to
 * "Czechia and Slovakia"; the visitor's own country's regions come first.
 * The server renders `defaultCountry`'s order, the browser re-sorts.
 */
export function AccountantRegionFilter({
  defaultCountry,
  selected,
  label,
  anyRegion,
  groups
}: {
  defaultCountry: string;
  selected: string | undefined;
  label: string;
  anyRegion: string;
  groups: Group[];
}) {
  const { country } = useMarketingCountry(defaultCountry);
  // A shared link with ?region= still shows its filter, whoever opens it.
  if (!groups.some((g) => g.country === country) && !selected) return null;
  const ordered = [...groups].sort((a, b) => Number(b.country === country) - Number(a.country === country));
  return (
    <label className="flex flex-col gap-1.5 text-sm font-semibold">
      {label}
      <select name="region" defaultValue={selected ?? ''} className={inputClass}>
        <option value="">{anyRegion}</option>
        {ordered.map((g) => (
          <optgroup key={g.country} label={g.name}>
            {g.regions.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}
