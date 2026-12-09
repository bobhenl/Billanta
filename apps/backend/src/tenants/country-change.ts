import { BadRequestException, ConflictException } from "@nestjs/common";
import {
  countryDocumentLanguage,
  countryPaymentTermsDays,
  homeCurrencyForCountry,
  isEnabledCountry,
  isPackHolidayRegion,
  isLegacyCountry,
  normalizeTaxIds,
  parseCountryList,
  type CountryList,
  type DocumentLanguage,
} from "@faktur/cz-compliance";
import { sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "../../drizzle/schema";

/**
 * The pack countries this deployment opened (EXTRA_COUNTRIES, `PL,DE` or
 * `all`, the same variable the frontend reads). CZ and SK are always open;
 * production lists further countries one at a time.
 */
export const extraCountries = (): CountryList => parseCountryList(process.env.EXTRA_COUNTRIES);

/**
 * The tax country picked at onboarding. Only an enabled country can be
 * chosen, and once an invoice has been issued under one country's rules
 * the choice is final: numbering, VAT and exports already depend on it.
 * Returns the columns to write, or nothing when the country stays.
 */
export function countryChange(
  current: string | null | undefined,
  requested: string | undefined,
  locked: boolean,
  extra: CountryList = extraCountries(),
): { country: string; homeCurrency: string } | null {
  if (requested === undefined) return null;
  const country = requested.trim().toUpperCase();
  if ((current ?? "").trim().toUpperCase() === country) return null;
  if (!isEnabledCountry(country, extra)) throw new BadRequestException("country_not_supported");
  if (locked) throw new ConflictException("country_locked");
  return { country, homeCurrency: homeCurrencyForCountry(country) };
}

/**
 * The seller address country after a tax-country change. The column
 * defaults to CZ and onboarding without a registry hit sends only the tax
 * country, so a DE company would print "Czechia" under its address. The
 * address follows the tax country when the patch does not set it and it
 * still showed the old tax country; an address abroad that the company
 * typed itself stays.
 */
export function addressCountryAfter(
  change: { country: string } | null,
  previousTaxCountry: string | null | undefined,
  currentAddress: string | null | undefined,
  requestedAddress: string | undefined,
): string | undefined {
  if (requestedAddress !== undefined || !change) return undefined;
  const address = (currentAddress ?? "").trim().toUpperCase();
  const previous = (previousTaxCountry ?? "CZ").trim().toUpperCase();
  return address === "" || address === previous ? change.country : undefined;
}

/**
 * The default document language after a tax-country change. The column
 * defaults to Czech, so without this a Swiss company would start issuing
 * Czech invoices. It follows the new country's language (the pack's
 * `invoice.language.default`: CH German, LU French) when the patch does not
 * set it and it still held the old country's language; a language the
 * company picked itself stays.
 */
export function documentLanguageAfter(
  change: { country: string } | null,
  previousTaxCountry: string | null | undefined,
  currentLanguage: string | null | undefined,
  requestedLanguage: string | undefined,
): DocumentLanguage | undefined {
  if (requestedLanguage !== undefined || !change) return undefined;
  const current = (currentLanguage ?? "").trim().toLowerCase();
  const previous = countryDocumentLanguage(previousTaxCountry ?? "CZ");
  return current === "" || current === previous ? countryDocumentLanguage(change.country) : undefined;
}

/**
 * The default payment term after a tax-country change. The column defaults
 * to the Czech 14 days; it follows the new country's usual term (the pack's
 * `defaults.paymentTermsDays`: IE 30, NZ 20) when the patch does not set it
 * and it still held the old country's term. A term the company chose stays.
 */
export function dueDaysAfter(
  change: { country: string } | null,
  previousTaxCountry: string | null | undefined,
  currentDays: number | null | undefined,
  requestedDays: number | undefined,
): number | undefined {
  if (requestedDays !== undefined || !change) return undefined;
  const next = countryPaymentTermsDays(change.country);
  if (currentDays != null && currentDays !== countryPaymentTermsDays(previousTaxCountry ?? "CZ")) return undefined;
  return currentDays === next ? undefined : next;
}

/**
 * The company and VAT IDs as they will be stored for `country`. CZ / SK keep
 * the IČO (8 digits) and DIČ (CZ/SK + 8–10 digits) formats the form has
 * always enforced; a pack country is checked and normalised by its pack
 * (USt-IdNr. checksum, NIP…). Throws `invalid_tax_id_<key>`.
 */
export function taxIdValues(
  country: string,
  input: { ico?: string | null; dic?: string | null; taxIds?: Record<string, string> | null },
): { ico?: string | null; dic?: string | null; taxIds?: Record<string, string> } {
  if (isLegacyCountry(country)) {
    if (input.ico && !/^\d{8}$/.test(input.ico)) throw new BadRequestException("invalid_tax_id_ico");
    if (input.dic && !/^[A-Z]{2}\d{8,10}$/.test(input.dic)) throw new BadRequestException("invalid_tax_id_dic");
    return { ico: input.ico, dic: input.dic, taxIds: input.taxIds ?? undefined };
  }
  const result = normalizeTaxIds(country, input);
  if (!result.ok) throw new BadRequestException(`invalid_tax_id_${result.invalid}`);
  return { ico: result.ico, dic: result.dic, taxIds: result.taxIds };
}

/** Locked once any invoice left draft / review; RLS keeps the check to this company. */
export async function isCountryLocked(db: PostgresJsDatabase<typeof schema>): Promise<boolean> {
  const [row] = await db.execute<{ locked: boolean }>(
    sql`SELECT EXISTS (SELECT 1 FROM invoices WHERE status NOT IN ('draft', 'pending_review')) AS locked`,
  );
  return Boolean(row?.locked);
}

/**
 * The holiday region (DE Land, CH canton) to store, or undefined to leave it.
 * It must be one of the tax country's `holidayRegions`; a country change
 * drops a region that no longer fits, so DE-BY never outlives a move to CH.
 */
export function holidayRegionValue(
  country: string,
  requested: string | null | undefined,
  current: string | null | undefined,
  countryChanged: boolean,
): string | null | undefined {
  if (requested === undefined) {
    return countryChanged && current && !isPackHolidayRegion(country, current) ? null : undefined;
  }
  if (requested === null || requested.trim() === "") return null;
  const region = requested.trim().toUpperCase();
  if (!isPackHolidayRegion(country, region)) throw new BadRequestException("invalid_holiday_region");
  return region;
}
