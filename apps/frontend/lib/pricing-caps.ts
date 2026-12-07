import { countryFeatures, countryPack, homeCurrencyForCountry, isLegacyCountry, packReturnSummary, platformVatTreatment } from '@faktur/cz-compliance';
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
    // The same list businessBuyerGap (apps/backend/src/billing/business-buyer.ts) sells to:
    // CZ / SK by IČO, the rest of the EU by VIES, GB, AU, NZ, CA, US, SG and HK by a valid business number.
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
