import { countryFeatures, countryPack, homeCurrencyForCountry, isLegacyCountry, packReturnSummary, platformVatTreatment } from '@faktur/cz-compliance';
import { eurPriceTier } from './plan-currencies';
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
    // Run time, the same variable the backend's checkout reads, so the page and the charge switch together.
    eurTier: eurPriceTier(code, process.env.PLAN_EUR_HIGH_TIER),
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
