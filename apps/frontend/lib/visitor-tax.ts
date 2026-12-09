import { countryInvoiceSample } from '@faktur/cz-compliance';

/**
 * The name of the sales tax in a visitor's country, for copy like "not
 * registered for {tax}": "GST" in Australia, "Sales tax" in the US, from the
 * country pack. `none` when the pack has no name (or there is no pack, or it
 * is Czechia or Slovakia, whose pages have their own copy); the messages
 * then fall back to the plain word with an ICU select on `none`.
 */
export function visitorTaxName(country: string, today: string): string {
  return countryInvoiceSample(country, today, 'en')?.taxName ?? 'none';
}
