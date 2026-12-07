import { countryFeatures, countryPack, homeCurrencyForCountry, isEuCountry, isLegacyCountry, packReturnSummary } from '@faktur/cz-compliance';
import type { PricingCaps } from './pricing-country';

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
  return {
    legacy,
    home: homeCurrencyForCountry(code),
    // Mirrors businessBuyerGap in apps/backend/src/billing/business-buyer.ts:
    // CZ / SK by IČO, the rest of the EU by a VAT ID that VIES confirms, nobody else yet.
    paidOnSale: legacy || isEuCountry(code),
    ubl: pack != null,
    xrechnung: features.xrechnung,
    ksef: features.ksefFile,
    epcQr: pack?.payments.qr?.includes('epc') ?? false,
    vies: pack != null && pack.euMember,
    calendar: features.packTaxCalendar,
    returnForm: features.packReturnSummary ? (packReturnSummary(code)?.form ?? null) : null
  };
}
