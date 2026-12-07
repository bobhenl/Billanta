/**
 * Which homepage sentence a country gets. Each choice mirrors what the app
 * does for a company registered there, so the page never promises a feature
 * that country does not have. Pure, so the browser can switch the copy and
 * the node tests can pin every branch.
 */

/**
 * The payment QR code printed on the country's invoices. QR Platba (CZ) and
 * PAY by square (SK) are always there; packs get the EPC code when they list
 * it (euro invoices with an IBAN) and the Swiss QR-bill in CH and LI
 * (`hasSwissQrBill`). Other schemes in the packs (FPS, PayNow, PromptPay …)
 * are not printed yet, so they get no QR line at all.
 */
export type QrVariant = 'cz' | 'sk' | 'epc' | 'swiss';

export function qrVariant(country: string, packQr: readonly string[] | null | undefined): QrVariant | null {
  const code = country.toUpperCase();
  if (code === 'CZ') return 'cz';
  if (code === 'SK') return 'sk';
  if (packQr?.includes('swiss_qr')) return 'swiss';
  if (packQr?.includes('epc')) return 'epc';
  return null;
}

/**
 * How paid invoices get matched. The Fio connection is the Czech one; PSD2
 * (Enable Banking) covers the EEA list in `PSD2_COUNTRIES`; PayPal, Stripe and
 * statement upload work everywhere, which is what the rest of the world gets.
 */
export type BankVariant = 'fio' | 'psd2' | 'other';

export function bankVariant(country: string, psd2Countries: readonly string[]): BankVariant {
  const code = country.toUpperCase();
  if (code === 'CZ') return 'fio';
  return psd2Countries.includes(code) ? 'psd2' : 'other';
}

/**
 * The tax return the app helps with: the full XML filings for CZ (EPO) and
 * SK (eDane), the per-box figures for packs with a return summary (`returnForm`,
 * e.g. VAT100 or BAS), nothing for the rest.
 */
export type VatVariant = { kind: 'cz' } | { kind: 'sk' } | { kind: 'pack'; form: string } | null;

export function vatVariant(country: string, returnForm: string | null | undefined): VatVariant {
  const code = country.toUpperCase();
  if (code === 'CZ') return { kind: 'cz' };
  if (code === 'SK') return { kind: 'sk' };
  return returnForm ? { kind: 'pack', form: returnForm } : null;
}

export type HomeFeatureKey = 'aiVoice' | 'qr' | 'bankSync' | 'reminders' | 'vat' | 'taxEstimate' | 'recurring' | 'clientPortal' | 'expenses';

/** Work everywhere; they fill the grid where a country lacks one of the six headline features. */
const FALLBACK_FEATURES: HomeFeatureKey[] = ['recurring', 'clientPortal', 'expenses'];

/**
 * The six homepage features for a country. "What you keep" needs the Czech
 * sole-trader rules (the backend refuses other home currencies), so it is
 * shown only where `netIncome` is true.
 */
export function homeFeatureKeys(facts: { qr: QrVariant | null; vat: VatVariant; netIncome: boolean }): HomeFeatureKey[] {
  const keys: HomeFeatureKey[] = ['aiVoice'];
  if (facts.qr) keys.push('qr');
  keys.push('bankSync', 'reminders');
  if (facts.vat) keys.push('vat');
  if (facts.netIncome) keys.push('taxEstimate');
  for (const extra of FALLBACK_FEATURES) if (keys.length < 6) keys.push(extra);
  return keys;
}

/** Message key under `marketing.features` for a feature's description in this country. */
export function featureDescriptionKey(key: HomeFeatureKey, facts: { qr: QrVariant | null; bank: BankVariant; vat: VatVariant }): string {
  switch (key) {
    case 'qr':
      return `qr.${facts.qr ?? 'epc'}`;
    case 'bankSync':
      return `bankSync.${facts.bank}`;
    case 'reminders':
      // The reminder carries the QR code only where the invoice has one.
      return facts.qr ? 'reminders.description' : 'reminders.descriptionLink';
    case 'vat':
      return facts.vat?.kind === 'pack' ? 'vat.pack' : `vat.${facts.vat?.kind ?? 'cz'}`;
    default:
      return `${key}.description`;
  }
}

/** Message key for a feature's title; only the pack VAT line has its own, as it is not a full return. */
export function featureTitleKey(key: HomeFeatureKey, facts: { vat: VatVariant }): string {
  return key === 'vat' && facts.vat?.kind === 'pack' ? 'vat.titlePack' : `${key}.title`;
}

const HOME_FAQ = ['free', 'slovakia', 'countries', 'isdoc', 'ares', 'voice', 'data'] as const;
export type HomeFaqKey = (typeof HOME_FAQ)[number];

/** Slovakia, ISDOC and ARES only concern Czech and Slovak companies; elsewhere they would be noise. */
export function homeFaqKeys(country: string): HomeFaqKey[] {
  const code = country.toUpperCase();
  if (code === 'CZ' || code === 'SK') return [...HOME_FAQ];
  return HOME_FAQ.filter((k) => k !== 'slovakia' && k !== 'isdoc' && k !== 'ares');
}
