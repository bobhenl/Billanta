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
 * How paid invoices get matched. Fio (a Czech bank with Slovak branches) has
 * its own API; PayPal, Stripe and statement upload work everywhere. PSD2 over
 * Enable Banking is not live yet, so the public site does not promise it:
 * `PSD2_COUNTRIES` stays in cz-compliance for when it is.
 */
export type BankVariant = 'fio' | 'other';

export function bankVariant(country: string): BankVariant {
  const code = country.toUpperCase();
  return code === 'CZ' || code === 'SK' ? 'fio' : 'other';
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

/**
 * Countries a public feature's Czech or Slovak content holds for. Feature
 * pages and cards outside them say so (components/marketing-country-scope.tsx):
 * ISDOC and the XML tax filings are offered to CZ and SK companies only, and
 * "what you keep" needs the Czech sole-trader rules. The other feature pages
 * work in every open country, or already say where they don't.
 */
const CZ_SK = ['CZ', 'SK'] as const;
export const FEATURE_SCOPES: Readonly<Record<string, readonly string[]>> = {
  isdoc: CZ_SK,
  vat: CZ_SK,
  taxEstimate: ['CZ']
};

/** Whether `country` is outside `scope`; no scope covers everyone. */
export function outsideScope(country: string, scope: readonly string[] | undefined): boolean {
  return !!scope?.length && !scope.includes(country.toUpperCase());
}

/** The two countries the original copy of the public pages was written for. */
export const isHomeCountry = (country: string): boolean => {
  const code = country.toUpperCase();
  return code === 'CZ' || code === 'SK';
};

/**
 * Which copy of a feature page (lib/feature-pages.ts) a country reads:
 * `home` is the Czech/Slovak text in `featurePages.items.<key>`, the others
 * are overlays in `featureCountry.items.<key>.<variant>`. null means the
 * country does not get the feature at all: its card leaves /features and
 * its page shows a note pointing to what the country gets instead.
 */
export type FeatureVariant = 'home' | 'intl' | 'epc' | 'swiss' | RegistryVariant;

/**
 * The registers the customer lookup reaches for a company at home in this
 * country (the backend's registryForCountry and company-registers.ts in
 * cz-compliance). `intl`: an EU country with a register of its own, so
 * VIES, that register and the LEI index; `eu`: an EU country answered
 * through VIES and the LEI index; `national`: outside the EU with its own
 * register, plus the LEI index; `lei`: the LEI index only.
 */
export type RegistryVariant = 'intl' | 'eu' | 'national' | 'lei';

/**
 * Pack countries whose own register answers without an API key, so the page
 * can promise it on every deployment. AU, CA, GB, IE, JP, NL and NZ have a
 * register too, but only with a key the owner may not have set; without one
 * they fall back to the LEI index, and the page does not promise more.
 */
export const OWN_REGISTER_COUNTRIES: ReadonlySet<string> = new Set(['CH', 'DK', 'EE', 'FI', 'FR', 'HK', 'LT', 'LV', 'NO', 'PL', 'RO', 'SG']);

export function registryVariant(country: string, eu: boolean): RegistryVariant {
  const own = OWN_REGISTER_COUNTRIES.has(country.toUpperCase());
  if (eu) return own ? 'intl' : 'eu';
  return own ? 'national' : 'lei';
}

/** Pages whose CZ/SK copy names Czech banks, registers, laws or prices, and which have an `intl` overlay. */
export const FEATURE_INTL_KEYS: readonly string[] = [
  'registry',
  'bilingual',
  'requirements',
  'bankMatching',
  'bankSync',
  'accounting',
  'currencies',
  'aiPrefill',
  'expenses',
  'integrations',
  'companies',
  'reminders',
  'emails'
];

export function featureVariant(
  key: string,
  country: string,
  facts: { qr: QrVariant | null; netIncome: boolean; registry?: RegistryVariant }
): FeatureVariant | null {
  const home = isHomeCountry(country);
  switch (key) {
    case 'registry':
      return home ? 'home' : (facts.registry ?? 'intl');
    case 'qr':
      if (home) return 'home';
      return facts.qr === 'swiss' ? 'swiss' : facts.qr === 'epc' ? 'epc' : null;
    case 'isdoc':
    case 'vat':
      return home ? 'home' : null;
    // Worked out with the Czech sole-trader rules only, so Slovakia does not get it either.
    case 'taxEstimate':
      return facts.netIncome ? 'home' : null;
    default:
      return home || !FEATURE_INTL_KEYS.includes(key) ? 'home' : 'intl';
  }
}

/**
 * Fills `{example}` in a feature copy (strings, lists and nested objects)
 * with the country's own example, such as the bilingual label pair.
 */
export function fillExample<T>(copy: T, example: string): T {
  const fill = (v: unknown): unknown =>
    typeof v === 'string'
      ? v.replaceAll('{example}', example)
      : Array.isArray(v)
        ? v.map(fill)
        : v && typeof v === 'object'
          ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)]))
          : v;
  return fill(copy) as T;
}

/** The page a country without the feature is pointed to instead. */
export const FEATURE_INSTEAD: Readonly<Record<string, string>> = {
  qr: 'card-payments',
  isdoc: 'accountant-export',
  vat: 'accountant-export',
  taxEstimate: 'expense-tracking'
};

/** The law the invoice templates follow: Slovak on the sk pages, Czech in every other language (lib/public-tools.ts). */
export const templateLawCountry = (locale: string): 'CZ' | 'SK' => (locale === 'sk' ? 'SK' : 'CZ');

/** The market /compare describes: the Slovak apps on sk, the Czech ones elsewhere (marketOf in lib/competitors.ts). */
export const compareMarketCountry = (locale: string): 'CZ' | 'SK' => (locale === 'sk' ? 'SK' : 'CZ');

/**
 * The parts of the homepage's "outside Czechia and Slovakia?" answer, from
 * the pack countries this deployment opened (EXTRA_COUNTRIES). With none
 * open the answer is "not yet", so the page never names a country nobody can
 * sign up from, and an opened country shows up without a copy change.
 */
export type CountriesAnswer = { kind: 'none' } | { kind: 'open'; countries: string[]; xrechnung: boolean; returns: string[] };

export function countriesAnswer(packs: readonly { code: string; xrechnung: boolean; returnForm: string | null }[]): CountriesAnswer {
  if (!packs.length) return { kind: 'none' };
  return {
    kind: 'open',
    countries: packs.map((p) => p.code),
    xrechnung: packs.some((p) => p.xrechnung),
    returns: packs.filter((p) => p.returnForm).map((p) => p.code)
  };
}
