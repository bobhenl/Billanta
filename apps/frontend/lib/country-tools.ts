import { RATE_SOURCES, SIMPLIFIED_REGIMES, type RateSourceSpec, type SimplifiedRegime } from '@faktur/cz-compliance';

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
 * Existing calculators whose rules are one country's. They carry a country
 * badge and are grouped under that country on the hub.
 */
export const CALCULATOR_COUNTRY: Readonly<Record<string, string>> = {
  'cnb-exchange-rates': 'CZ',
  'flat-tax': 'CZ',
  'unreliable-vat-payer': 'CZ'
};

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

export interface CountryToolLink {
  href: string;
  /** Message key of the link text, under `countryTools`, or a full `tools.` key. */
  kind: 'rates' | 'regime' | 'calculator';
  id: string;
}

/**
 * Hub groups: one per country, Czechia first (the home market), then the
 * others by the order of their first tool. Used by the calculators index.
 */
export function countryToolGroups(): { country: string; links: CountryToolLink[] }[] {
  const groups = new Map<string, CountryToolLink[]>();
  const add = (country: string, link: CountryToolLink) => groups.set(country, [...(groups.get(country) ?? []), link]);
  for (const [slug, country] of Object.entries(CALCULATOR_COUNTRY)) add(country, { href: `/calculators/${slug}`, kind: 'calculator', id: slug });
  for (const s of RATE_SOURCES) add(rateSourceCountry(s), { href: ratePagePath(s), kind: 'rates', id: s.id });
  for (const r of SIMPLIFIED_REGIMES) add(r.country, { href: regimePagePath(r), kind: 'regime', id: r.id });
  return [...groups].map(([country, links]) => ({ country, links }));
}
