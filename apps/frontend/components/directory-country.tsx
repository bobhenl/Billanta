'use client';

import type { ReactNode } from 'react';
import { useMarketingCountry } from '@/components/marketing-country';
import { sectionOf } from '@/lib/directory-country';

/**
 * The listings of one country section, server-rendered per section: the
 * one picked by `?country=` (`chosen`), else the visitor's country. A
 * section with no listings gets `emptyText` (its `{country}` replaced by
 * the country's name) and `emptyAction`.
 */
export function CountrySections({
  defaultCountry,
  chosen,
  sections,
  names,
  emptyText,
  emptyTextFor = {},
  emptyAction
}: {
  defaultCountry: string;
  chosen?: string;
  sections: Readonly<Record<string, ReactNode>>;
  names: Readonly<Record<string, string>>;
  emptyText: string;
  /** Section-specific empty text, e.g. the Czech and Slovak one from before the directories opened up. */
  emptyTextFor?: Readonly<Record<string, string>>;
  emptyAction?: ReactNode;
}) {
  const { country } = useMarketingCountry(defaultCountry);
  const section = chosen ?? sectionOf(country);
  if (sections[section]) return <>{sections[section]}</>;
  return (
    <div className="mt-6 rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
      <p>{(emptyTextFor[section] ?? emptyText).replace('{country}', names[section] ?? section)}</p>
      {emptyAction}
    </div>
  );
}

/** Content for one section only, e.g. the Czech and Slovak town links. */
export function SectionOnly({ section, defaultCountry, chosen, children }: { section: string; defaultCountry: string; chosen?: string; children: ReactNode }) {
  const { country } = useMarketingCountry(defaultCountry);
  return <>{(chosen ?? sectionOf(country)) === section ? children : null}</>;
}

/** A count for the section shown (e.g. listings per trade), nothing when it is zero. */
export function SectionCount({ defaultCountry, chosen, counts }: { defaultCountry: string; chosen?: string; counts: Readonly<Record<string, number>> }) {
  const { country } = useMarketingCountry(defaultCountry);
  const n = counts[chosen ?? sectionOf(country)];
  return n ? <span className="text-xs text-muted-foreground">{n}</span> : null;
}

/** The name of the section shown, for the "Showing …" line next to the country links. */
export function SectionName({ defaultCountry, chosen, names }: { defaultCountry: string; chosen?: string; names: Readonly<Record<string, string>> }) {
  const { country } = useMarketingCountry(defaultCountry);
  const section = chosen ?? sectionOf(country);
  return <>{names[section] ?? section}</>;
}
