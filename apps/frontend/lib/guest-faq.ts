/**
 * The FAQ under the guest invoice form (`guestInvoice.faq`) comes in three
 * variants: Czech rules (ARES, QR Platba, EET), Slovak rules (RPO, PAY by
 * square, eKasa) and a general one with no Czech or Slovak claims. The
 * page shows the visitor's country's variant; the FAQPage data is the one
 * the server renders by default, so the markup never answers for a country
 * the page does not show. Pure data, safe for the browser bundle.
 */
export type GuestFaqVariant = 'cz' | 'sk' | 'intl';
export const GUEST_FAQ_VARIANTS: readonly GuestFaqVariant[] = ['cz', 'sk', 'intl'];

/** Country → variant for CountryVariants; any other country gets `intl`. */
export const GUEST_FAQ_VARIANT_OF: Readonly<Record<string, GuestFaqVariant>> = { CZ: 'cz', SK: 'sk' };

export function guestFaqVariant(country: string): GuestFaqVariant {
  return GUEST_FAQ_VARIANT_OF[country.toUpperCase()] ?? 'intl';
}
