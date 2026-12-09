import { countryPack, hasSampleNames, isLegacyCountry, onboardingCountries, parseCountryList } from '@faktur/cz-compliance';

/**
 * Server-only. The countries this deployment serves, read per request:
 * EXTRA_COUNTRIES (`DE,PL` or `all`, the same value the backend reads) opens
 * pack countries for real, COMING_SOON_COUNTRIES only lists more of them as
 * "coming soon". CZ and SK are always open. Pages built at build time must
 * not call this; they ask /api/public/countries from the browser instead.
 */
export function openCountries(): { code: string; active: boolean }[] {
  return onboardingCountries(parseCountryList(process.env.EXTRA_COUNTRIES), parseCountryList(process.env.COMING_SOON_COUNTRIES));
}

/** Every country a company can be set up in right now: CZ, SK and the open packs (the newsletter and "add a company" lists). */
export function selectableCountries(): string[] {
  return openCountries()
    .filter((c) => c.active)
    .map((c) => c.code);
}

/** The open pack countries (CZ and SK left out): what the public samples and the demo may offer. */
export function openPackCountries(): string[] {
  return openCountries()
    .filter((c) => c.active && !isLegacyCountry(c.code))
    .map((c) => c.code);
}

/** Whether a pack country is open on this deployment. */
export const isOpenPackCountry = (code: string): boolean => openPackCountries().includes(code.toUpperCase());

/**
 * The countries that get an `/invoicing-in/<code>` page: open here, with sample
 * parties and the pack's own invoice requirements, so each page shows data no
 * other page has. The route and the sitemap both use this list.
 */
export function landingCountries(): string[] {
  return openPackCountries().filter((code) => hasSampleNames(code) && (countryPack(code)?.invoice.requirements.length ?? 0) > 0);
}
