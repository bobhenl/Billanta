import { countryFeatures, countryPack, homeCurrencyForCountry, isEuCountry, isLegacyCountry, packReturnSummary, platformVatTreatment } from '@faktur/cz-compliance';
import { marketOf } from './competitors';
import { marketDefaultCountry } from './market-variant';
import { formatPlanPrice, PLANS } from './plans';
import { openPackCountries } from './open-countries';
import { pricingTerms } from './plan-currencies';
import { fromPrice, initialCurrency, planPrice, type PricingCaps } from './pricing-country';

/**
 * The countries /pricing offers in its picker, and the one it opens with for
 * `locale`: the default country of the public pages (marketDefaultCountry),
 * which the middleware also falls back to.
 */
export function pricingCountries(locale: string): { countries: string[]; defaultCountry: string } {
  const countries = ['CZ', 'SK', ...openPackCountries()];
  return { countries, defaultCountry: marketDefaultCountry(locale, countries) };
}

/**
 * The "from" price of marketing copy for `locale`, formatted: the price
 * /pricing opens with, from the same country, tier and currency. When the
 * locale names no country of its own (defaultCountryFor fell back to CZ for
 * a non-Czech locale), the base euro price, which every EU company pays.
 */
export function marketingFromPrice(locale: string): string {
  const { defaultCountry } = pricingCountries(locale);
  const known = locale === 'cs' || defaultCountry !== 'CZ';
  const { value, currency } = fromPrice(known ? pricingCaps(defaultCountry) : null);
  return formatPlanPrice(value, currency, locale);
}

/**
 * `{start}` and `{plus}` of `pricing.metaDescription`: the yearly-billed
 * monthly prices /pricing opens with for `locale` (country, tier and
 * currency), so the snippet quotes what the page shows.
 */
export function pricingMetaParams(locale: string): { start: string; plus: string } {
  const caps = pricingCaps(pricingCountries(locale).defaultCountry);
  const currency = initialCurrency(caps);
  const yearly = (key: 'start' | 'plus') => formatPlanPrice(planPrice(PLANS.find((p) => p.key === key)!, currency, caps.tier).yearly, currency, locale);
  return { start: yearly('start'), plus: yearly('plus') };
}

/**
 * The Billanta entry price in the comparison tables (`comparePage.rows.entry.billanta`),
 * for the locale's market: Czech companies (cs, en and the rest) or Slovak
 * ones (sk). Both are in the EU, so always the base list.
 */
export function compareEntryPrice(locale: string): string {
  const { value, currency } = fromPrice(pricingCaps(marketOf(locale) === 'sk' ? 'SK' : 'CZ'));
  return formatPlanPrice(value, currency, locale);
}

/**
 * Server side of /pricing: what the price list may promise a company in
 * `country`, read from the same capability flags and country pack the app
 * itself branches on. Kept apart from lib/pricing-country.ts so the client
 * bundle gets this small object instead of every country pack.
 */
export function pricingCaps(country: string): PricingCaps {
  const code = country.toUpperCase();
  const features = countryFeatures(code);
  const legacy = isLegacyCountry(code);
  const pack = legacy ? null : countryPack(code);
  const home = homeCurrencyForCountry(code);
  // Run time, the same variables the backend's checkout reads, so the page and the charge switch together.
  const terms = pricingTerms(code, home, isEuCountry(code), {
    tiers: process.env.PLAN_COUNTRY_TIERS,
    eurHigh: process.env.PLAN_EUR_HIGH_TIER,
    extra: process.env.NEXT_PUBLIC_PLAN_EXTRA_CURRENCIES
  });
  return {
    legacy,
    home,
    tier: terms.tier,
    locked: terms.locked,
    // The same list businessBuyerGap (apps/backend/src/billing/business-buyer.ts) sells to:
    // CZ / SK by IČO, the rest of the EU by VIES, GB, AU, NZ, CA, US, SG, HK, CH, LI and JP by a valid
    // business number. The page has no province, so Canada stays on sale; a company in Québec is
    // refused at checkout (business_region_unsupported) and sees why on the billing page.
    paidOnSale: platformVatTreatment(code) !== null,
    ubl: pack != null,
    xrechnung: features.xrechnung,
    ksef: features.ksefFile,
    epcQr: pack?.payments.qr?.includes('epc') ?? false,
    vies: pack != null && pack.euMember,
    calendar: features.packTaxCalendar,
    returnForm: features.packReturnSummary ? (packReturnSummary(code)?.form ?? null) : null
  };
}
