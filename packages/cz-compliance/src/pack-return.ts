import { countryPack } from './countries/index.js';
import type { CountryDefaults, ReturnSummaryForm } from './countries/types.js';
import { isActiveCountry } from './tenant-country.js';

/**
 * Return summary and defaults of a country pack. CZ and SK keep their own
 * VAT return modules, so they never come through here. Callers branch on
 * whether this returns something, never on a country code. The pack's tax
 * calendar lives in pack-tax-deadlines.ts.
 */
export function packReturnSummary(country: string | null | undefined): ReturnSummaryForm | null {
  const code = (country ?? '').trim().toUpperCase();
  if (!code || isActiveCountry(code)) return null;
  return countryPack(code)?.returnSummary ?? null;
}

export function packDefaults(country: string | null | undefined): CountryDefaults | null {
  const code = (country ?? '').trim().toUpperCase();
  if (!code || isActiveCountry(code)) return null;
  return countryPack(code)?.defaults ?? null;
}
