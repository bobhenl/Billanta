// Client-safe (no next/headers): what the dashboard offers a company of a
// given tax country. Every rule reads the country pack (countryFeatures,
// taxIdLabel) so a new pack country needs no change here.
import { countryFeatures, czSkAppsOn, homeMarketCountries, isLegacyCountry, sampleNames, taxIdLabel, type CountryPrefs } from '@faktur/cz-compliance';
import type { CompanyRegistry } from '@/components/registry-picker';
import { registryForCountry } from './company-lookup';

const upper = (code: string | null | undefined) => (code ?? '').trim().toUpperCase();

/**
 * The Confidential mode texts name ISDOC (and Pohoda / Money exports), which
 * a company outside CZ / SK does not have; it reads the `…Generic` key.
 */
export const vaultCopyKey = <K extends string>(key: K, country: string): K | `${K}Generic` =>
  countryFeatures(upper(country) || 'CZ').isdoc ? key : `${key}Generic`;

/** The referral texts say "1 credit = 1 Kč"; a company billed in another currency reads the `…Generic` key. */
export const referralCopyKey = <K extends string>(key: K, country: string): K | `${K}Generic` =>
  isLegacyCountry(upper(country) || 'CZ') ? key : `${key}Generic`;

/** Domain of placeholder addresses and hosts: the Czech one at home, the neutral one elsewhere. */
export const exampleDomain = (country: string): string => (isLegacyCountry(country) ? 'example.cz' : 'example.com');

/**
 * Invented names for a "your name or company name" placeholder in a pack
 * country (Jonas Weber / Birkenfeld Webdesign GmbH), so the legal form is the
 * local one. Null for CZ / SK, which keep their own wording (Jan Novák nebo
 * Novák s.r.o.).
 */
export function namePlaceholderParts(country: string): { person: string; company: string } | null {
  if (isLegacyCountry(country)) return null;
  const names = sampleNames(upper(country));
  return { person: names.freelancer.name, company: names.company.name };
}

/**
 * The label in front of a party's company or VAT ID on a detail row. A Czech
 * or Slovak party keeps IČO / DIČ, a pack-country party gets its pack's name
 * (CRO number, Corporate number…). A party from anywhere else gets IČO / DIČ
 * at a Czech or Slovak company, where everyone reads them, and the generic
 * label elsewhere.
 */
export function partyIdLabel(opts: {
  column: 'ico' | 'dic';
  /** The contact's own country; blank falls back to the company's. */
  partyCountry?: string | null;
  tenantCountry: string;
  locale: string;
  generic: { ico: string; dic: string };
}): string {
  const country = upper(opts.partyCountry) || upper(opts.tenantCountry);
  if (isLegacyCountry(country)) return opts.column === 'ico' ? 'IČO' : 'DIČ';
  const own = taxIdLabel(country, opts.column, opts.locale);
  if (own) return own;
  if (isLegacyCountry(opts.tenantCountry)) return opts.column === 'ico' ? 'IČO' : 'DIČ';
  return opts.generic[opts.column];
}

/**
 * What the company's own IDs are called where a Czech screen says IČO / DIČ
 * (import wizard hints, template variable labels): null for a Czech or Slovak
 * company, which keeps that wording, else the pack's names or the generic ones.
 */
export function companyIdTerms(country: string, locale: string, generic: { ico: string; dic: string }): { ico: string; dic: string } | null {
  if (isLegacyCountry(upper(country))) return null;
  const label = (column: 'ico' | 'dic') => partyIdLabel({ column, tenantCountry: country, locale, generic });
  return { ico: label('ico'), dic: label('dic') };
}

/** `partyIdLabel` bound to one company and locale, for lists that label many rows. */
export const partyIdLabeler =
  (tenantCountry: string, locale: string, generic: { ico: string; dic: string }) =>
  (column: 'ico' | 'dic', partyCountry?: string | null) =>
    partyIdLabel({ column, partyCountry, tenantCountry, locale, generic });

/** The import wizard's apps that exist only on the Czech and Slovak market. */
const CZ_SK_IMPORT_SOURCES = new Set(['fakturoid', 'idoklad', 'superfaktura', 'vyfakturuj', 'kros', 'bitfaktura', 'faktorio']);

/** The import sources a company of this country can come from, in the given order. */
export function importSourcesFor<S extends string>(sources: readonly S[], country: string, prefs?: CountryPrefs | null): S[] {
  if (czSkAppsOn(country, prefs)) return [...sources];
  return sources.filter((s) => !CZ_SK_IMPORT_SOURCES.has(s));
}

/**
 * The hand-made CSV template of the import wizard. Czech headers and dates
 * for a Czech or Slovak company, English ones (which the importer reads as
 * well) with ISO dates and the home currency elsewhere.
 */
export function importTemplateCsv(country: string, currency: string): string {
  if (isLegacyCountry(country)) {
    return (
      'Číslo faktury;Odběratel;IČO;DIČ;E-mail;Datum vystavení;Datum splatnosti;DUZP;Celkem bez DPH;Celkem s DPH;Měna;Stav;Datum úhrady\n' +
      '2025-0001;Příklad s.r.o.;12345678;CZ12345678;fakturace@priklad.cz;2.1.2025;16.1.2025;2.1.2025;1000,00;1210,00;CZK;Zaplaceno;10.1.2025\n'
    );
  }
  return (
    'Invoice number;Customer;Company ID;VAT ID;Email;Issue date;Due date;Total;Currency;Status;Paid date\n' +
    `2025-0001;Example Ltd;;;billing@example.com;2025-01-02;2025-01-16;1000.00;${upper(currency) || 'EUR'};Paid;2025-01-10\n`
  );
}

/** Czech creator platforms that pay out to Czech and Slovak creators only (backend platforms.ts). */
const CZ_SK_PAYOUT_PLATFORMS = new Set(['herohero', 'forendors']);

/** The payout-import platforms a company of this country can use, in the given order. */
export function payoutPlatformsFor<P extends { id: string }>(platforms: readonly P[], country: string, prefs?: CountryPrefs | null): P[] {
  // Same switch as the backend's payoutPlatformOffered.
  if (prefs?.czSkApps ?? countryFeatures(country).czSkPayoutPlatforms) return [...platforms];
  return platforms.filter((p) => !CZ_SK_PAYOUT_PLATFORMS.has(p.id));
}

export type BankProvider = 'psd2' | 'fio' | 'paypal' | 'stripe';

/** The bank connections offered on /bank: PSD2 where it runs, Fio only to a Czech or Slovak company. */
export function bankProvidersFor(country: string, psd2Available: boolean): BankProvider[] {
  const fio = countryFeatures(country).fioBank;
  return [...(psd2Available ? (['psd2'] as const) : []), ...(fio ? (['fio'] as const) : []), 'paypal', 'stripe'];
}

/** The PSD2 country preselected: the company's own when its banks are listed, else the first. */
export function psd2DefaultCountry(countries: readonly string[], tenantCountry: string): string {
  const own = upper(tenantCountry);
  return countries.includes(own) ? own : (countries[0] ?? own) || 'CZ';
}

/**
 * The register the customer search asks. "auto" means CZ + SK (ARES and RPO)
 * for a Czech or Slovak company; elsewhere it follows the company's own
 * country, since its customers are mostly at home and ARES knows none of them.
 */
export function customerSearchRegistry(picked: CompanyRegistry, sellerCountry: string): CompanyRegistry {
  return picked === 'auto' && !isLegacyCountry(sellerCountry) ? registryForCountry(sellerCountry) : picked;
}

/** The customer-country options of the invoice list filter: the home market's countries, then "abroad". */
export function invoiceCountryFilters(country: string): string[] {
  return [...homeMarketCountries(country), 'foreign'];
}
