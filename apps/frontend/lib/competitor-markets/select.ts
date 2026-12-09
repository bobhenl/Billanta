import { isIndexedLocale } from '@/i18n/locales';
import { COUNTRY_LOCALE } from '@/lib/cities/locales';
import type { CompetitorMarket, MarketBrand, MarketRow, MarketText } from './types';

/**
 * Pure helpers around one CompetitorMarket: which text a locale reads, where
 * a market page may be indexed, which brands get pages. No registry import,
 * so tests run them on a fixture.
 */

/** The two countries compared in lib/competitors.ts; a market file never covers them. */
export const CZSK_COUNTRIES: readonly string[] = ['CZ', 'SK'];

/** Slug, as in MarketBrand.key. */
const KEY = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * The locale `local` is written in: the market's own `localLocale`, else the
 * country's language from lib/cities/locales.ts (de for DE/AT/CH/LI, fr for
 * LU, sv for SE, ja for JP…). English-speaking countries have none, since
 * `en` already is their language.
 */
export function localLocaleOf(market: Pick<CompetitorMarket, 'country' | 'localLocale'>): string | null {
  const l = market.localLocale ?? COUNTRY_LOCALE[market.country];
  return l && l !== 'en' && l !== 'cs' && l !== 'sk' ? l : null;
}

/**
 * The text for a UI locale: `local` when the page is in the country's own
 * language and the text has it, else the cs/sk/en text of that locale, else
 * English (a German page about Japan reads English, not Japanese).
 */
export function marketText(text: MarketText, locale: string, local: string | null): string {
  if (local && locale === local && text.local) return text.local;
  if (locale === 'cs' || locale === 'sk') return text[locale];
  return text.en;
}

/** Every text of a market, for checks that must cover all of them. */
export function allTexts(market: CompetitorMarket): MarketText[] {
  return [
    ...market.rows.flatMap((r) => [r.label, ...Object.values(r.cells)]),
    ...(market.notes ?? []),
    ...market.brands.flatMap((b) => [b.page.lead, ...b.page.suitsUs, ...b.page.suitsThem, ...b.page.switchSteps])
  ];
}

/**
 * The locales a market's pages are indexed in: English, plus the country's
 * own locale when every text of the market has it (a half-translated page
 * would read as two languages). cs and sk exist so a Czech reader can follow
 * along, but nobody searches in Czech for German apps, so those copies are
 * noindex like every other locale. A locale that is off or not `indexed`
 * yet (i18n/locales.ts) is never one, through `isIndexed`.
 */
export function marketIndexLocales(market: CompetitorMarket, isIndexed: (l: string) => boolean = isIndexedLocale): string[] {
  const local = localLocaleOf(market);
  const native = local && allTexts(market).every((t) => !!t.local) ? ['en', local] : ['en'];
  return native.filter(isIndexed);
}

/** A market needs two competitors before each gets a page of its own; one alone is a thin page next to the table. */
export const MIN_BRAND_PAGES = 2;

/** The brands with a /compare/<cc>/<key> page. */
export function marketBrandPages(market: CompetitorMarket): MarketBrand[] {
  return market.brands.length >= MIN_BRAND_PAGES ? market.brands : [];
}

/** The homepage teaser's rows: the ones the CZ/SK teaser shows when the market has them, topped up in table order. */
export function teaserRows(market: CompetitorMarket, keys: readonly string[] = ['free', 'entry', 'ai', 'taxEstimate'], size = 4): MarketRow[] {
  const picked = keys.flatMap((k) => market.rows.filter((r) => r.key === k));
  for (const r of market.rows) {
    if (picked.length >= size) break;
    if (!picked.includes(r)) picked.push(r);
  }
  return picked.slice(0, size);
}

/** Lower-case URL segment of a market (/compare/de). */
export const marketSlug = (country: string) => country.toLowerCase();

/**
 * What /compare shows a visitor from `country`: the CZ/SK table, a market
 * file's table, or the note that we have not compared their apps.
 */
export function comparisonFor(country: string, marketCountries: readonly string[]): 'czsk' | 'market' | 'none' {
  if (CZSK_COUNTRIES.includes(country)) return 'czsk';
  return marketCountries.includes(country) ? 'market' : 'none';
}

/**
 * Checks a market file against the contract in types.ts. A broken file
 * fails the build (the pages are generated statically) instead of showing
 * an empty column or a stray key.
 */
export function marketProblems(market: CompetitorMarket, expectedCountry: string): string[] {
  const problems: string[] = [];
  if (market.country !== expectedCountry) problems.push(`country is ${market.country}, registered as ${expectedCountry}`);
  if (CZSK_COUNTRIES.includes(market.country)) problems.push('CZ and SK live in lib/competitors.ts');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(market.comparedAt)) problems.push(`comparedAt ${market.comparedAt} is not YYYY-MM`);
  const keys = market.brands.map((b) => b.key);
  if (!keys.length) problems.push('no brands');
  for (const k of keys) {
    if (!KEY.test(k)) problems.push(`brand key ${k} is not a slug`);
    if (k === 'billanta') problems.push('billanta needs no brand entry');
    if (keys.indexOf(k) !== keys.lastIndexOf(k)) problems.push(`brand key ${k} twice`);
  }
  const columns = ['billanta', ...keys];
  const rowKeys = market.rows.map((r) => r.key);
  if (!rowKeys.length) problems.push('no rows');
  for (const row of market.rows) {
    if (rowKeys.indexOf(row.key) !== rowKeys.lastIndexOf(row.key)) problems.push(`row ${row.key} twice`);
    for (const c of columns) if (!row.cells[c]) problems.push(`row ${row.key} has no cell for ${c}`);
    for (const c of Object.keys(row.cells)) if (!columns.includes(c)) problems.push(`row ${row.key} has a cell for unknown brand ${c}`);
    for (const g of row.good) if (!columns.includes(g)) problems.push(`row ${row.key} marks unknown brand ${g} good`);
  }
  for (const t of allTexts(market)) {
    for (const v of [t.en, t.cs, t.sk, t.local]) {
      if (v === undefined) continue;
      if (!v.trim()) problems.push('empty text');
      if (v.includes('—')) problems.push(`em dash in "${v.slice(0, 40)}"`);
    }
  }
  return problems;
}
