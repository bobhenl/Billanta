/**
 * Competitor comparison for a country outside CZ/SK (those two stay in
 * lib/competitors.ts with their cells in messages). One file per country,
 * `lib/competitor-markets/<cc>.ts`, exporting `market: CompetitorMarket`.
 *
 * Texts live here rather than in messages so every market is one
 * self-contained, reviewable file. Each text has English, Czech and Slovak
 * (every UI locale can fall back to one of them) and, where the country has
 * its own language among our locales, that language under `local`.
 *
 * Every competitor fact comes from the vendor's own public page listed in
 * `sources`, read on `comparedAt`. A fact the page does not state is "–"
 * (not stated), never guessed. Billanta's cells must be true for a company
 * registered in that country (its country pack), not for a Czech one.
 */

/** A UI text in English, Czech, Slovak and optionally the country's own locale (e.g. `de`, `sv`, `ja`). */
export type MarketText = { en: string; cs: string; sk: string; local?: string };

export type MarketBrand = {
  /** Slug, lower-case a-z0-9 and hyphens; also the /compare/<key> page. Unique within the market. */
  key: string;
  name: string;
  /** The vendor's public price list for this country. */
  pricingUrl: string;
  /** Every page a fact was read from. */
  sources: string[];
  /** Brand page prose, like comparePage.brands.<key> for CZ/SK. */
  page: {
    lead: MarketText;
    /** 3–4 reasons Billanta suits a reader better. Only true, checkable ones. */
    suitsUs: MarketText[];
    /** 2–3 honest reasons the competitor suits a reader better. */
    suitsThem: MarketText[];
    /** How to move data over (export format the vendor offers, our import). */
    switchSteps: MarketText[];
  };
};

export type MarketRow = {
  /** Reuse the CZ/SK row keys where the meaning matches (free, entry, bank, ai, voice, import, api, recurring, reminders, einvoice, currencies, mobile, history); a new key for a country-specific row. */
  key: string;
  label: MarketText;
  /** Cell per brand key, `billanta` included. */
  cells: Record<string, MarketText>;
  /** Brands that come out best on this row (highlighted). */
  good: string[];
};

export type CompetitorMarket = {
  /** ISO 3166-1 alpha-2, upper case. */
  country: string;
  /** YYYY-MM the sources were read. */
  comparedAt: string;
  /** Currency the prices are quoted in. */
  currency: string;
  /** Column order, `billanta` first (Billanta needs no MarketBrand entry). */
  brands: MarketBrand[];
  rows: MarketRow[];
  /** Short notes shown under the table (e.g. "prices without VAT"). */
  notes?: MarketText[];
  /**
   * The locale `local` texts are written in, when it is not the country's
   * default from lib/cities/locales.ts (de for DE/AT/CH/LI, fr for LU, nl,
   * sv, da, fi, et, lv, lt, ja). Set it e.g. to `de` for a Luxembourg file
   * written in German.
   */
  localLocale?: string;
};
