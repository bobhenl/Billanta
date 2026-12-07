import { RATE_SOURCES, SIMPLIFIED_REGIMES, type RateSourceSpec, type SimplifiedRegime } from '@faktur/cz-compliance';
import { COUNTRY_TOOLS, NATIONAL_TOOLS, countryToolPath, toolCountries, type CountryTool } from '@/lib/tool-countries';

/**
 * Per-country public tools: official exchange rates of other central banks
 * (`/calculators/exchange-rates/<source>`) and simplified income-tax
 * regimes (`/calculators/simplified-tax/<regime>`). The data and the
 * formulas live in @faktur/cz-compliance with their sources; this file only
 * maps them to pages. Every page is published in all languages: the rules
 * are those of one country, and the page says which one in its title, lead
 * and badge, so it reads as information about that country, not as advice
 * for the reader's own.
 */

export const RATE_PAGE_BASE = '/calculators/exchange-rates';
export const REGIME_PAGE_BASE = '/calculators/simplified-tax';

export const ratePagePath = (s: Pick<RateSourceSpec, 'id'>) => `${RATE_PAGE_BASE}/${s.id}`;
export const regimePagePath = (r: Pick<SimplifiedRegime, 'id'>) => `${REGIME_PAGE_BASE}/${r.id}`;

export function getRateSource(slug: string): RateSourceSpec | undefined {
  return RATE_SOURCES.find((s) => s.id === slug);
}

export function getRegime(slug: string): SimplifiedRegime | undefined {
  return SIMPLIFIED_REGIMES.find((r) => r.id === slug);
}

/** The country a rate list belongs to; the ECB list is the euro area's. */
export const rateSourceCountry = (s: RateSourceSpec): string => s.countries[0] ?? 'EU';

/**
 * Country name in the page language. 'EU' is not a region code
 * Intl knows everywhere, so the caller passes the translated "euro area".
 */
export function countryName(locale: string, code: string, euroArea: string): string {
  if (code === 'EU') return euroArea;
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

export type CountryToolLink =
  | { href: string; kind: 'rates' | 'regime' | 'calculator'; id: string }
  /** A pack country's VAT, invoice-requirements or tax-calendar page (tool-countries.ts). */
  | { href: string; kind: 'pack'; id: CountryTool };

/**
 * Hub groups, one per country: the national calculators (NATIONAL_TOOLS),
 * the pack pages of the countries switched on (EXTRA_COUNTRIES), the
 * central-bank rate lists and the simplified regimes. Sorted by the caller.
 */
export function countryToolGroups(): { country: string; links: CountryToolLink[] }[] {
  const groups = new Map<string, CountryToolLink[]>();
  const add = (country: string, link: CountryToolLink) => groups.set(country, [...(groups.get(country) ?? []), link]);
  for (const [slug, scope] of Object.entries(NATIONAL_TOOLS)) {
    for (const country of scope.countries) add(country, { href: `/calculators/${slug}`, kind: 'calculator', id: slug });
  }
  for (const tool of COUNTRY_TOOLS) {
    for (const country of toolCountries(tool)) add(country, { href: countryToolPath(tool, country), kind: 'pack', id: tool });
  }
  for (const s of RATE_SOURCES) add(rateSourceCountry(s), { href: ratePagePath(s), kind: 'rates', id: s.id });
  for (const r of SIMPLIFIED_REGIMES) add(r.country, { href: regimePagePath(r), kind: 'regime', id: r.id });
  return [...groups].map(([country, links]) => ({ country, links }));
}
