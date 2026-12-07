/**
 * The EEA countries Enable Banking covers, home markets first. Neobanks are
 * listed under their licence country: Revolut under LT (and most others),
 * Wise under BE. A country with no banks simply returns an empty list.
 *
 * Shared so the backend (which banks a company may connect) and the public
 * pages (which bank sync they may promise for a country) read one list.
 */
export const PSD2_COUNTRIES: readonly string[] = [
  'CZ', 'SK', 'AT', 'DE', 'PL', 'HU', 'LT', 'BE', 'BG', 'CY', 'DK', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'IE', 'IS',
  'IT', 'LI', 'LU', 'LV', 'MT', 'NL', 'NO', 'PT', 'RO', 'SE', 'SI',
];
