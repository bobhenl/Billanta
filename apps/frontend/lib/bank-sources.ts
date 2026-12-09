// Client-safe: what the "connect or upload" chooser on /bank offers a
// company of a given country. PSD2 runs through Enable Banking, which reaches
// EEA banks only (PSD2_COUNTRIES in @faktur/cz-compliance).
import { isLegacyCountry } from '@faktur/cz-compliance';
import { bankProvidersFor } from './country-ui';

const upper = (code: string | null | undefined) => (code ?? '').trim().toUpperCase();

/**
 * Well-known banks named on the PSD2 card, so a German company reads its own
 * banks rather than Czech ones. Only large retail banks every PSD2 aggregator
 * lists; a country left out gets the card without examples.
 */
const PSD2_EXAMPLE_BANKS: Readonly<Record<string, readonly string[]>> = {
  CZ: ['Česká spořitelna', 'ČSOB', 'Komerční banka', 'Revolut'],
  SK: ['Tatra banka', 'Slovenská sporiteľňa', 'VÚB', 'ČSOB'],
  AT: ['Erste Bank', 'Raiffeisen', 'Bank Austria', 'BAWAG'],
  DE: ['Sparkasse', 'Deutsche Bank', 'Commerzbank', 'N26'],
  PL: ['PKO BP', 'Pekao', 'mBank', 'ING'],
  HU: ['OTP Bank', 'K&H', 'MBH Bank'],
  LT: ['Swedbank', 'SEB', 'Luminor', 'Revolut'],
  BE: ['KBC', 'BNP Paribas Fortis', 'Belfius', 'Wise'],
  BG: ['UniCredit Bulbank', 'DSK Bank', 'Postbank'],
  CY: ['Bank of Cyprus', 'Hellenic Bank'],
  DK: ['Danske Bank', 'Nordea', 'Jyske Bank'],
  EE: ['Swedbank', 'SEB', 'LHV'],
  ES: ['Santander', 'BBVA', 'CaixaBank'],
  FI: ['OP', 'Nordea', 'Danske Bank'],
  FR: ['BNP Paribas', 'Crédit Agricole', 'Société Générale'],
  GR: ['National Bank of Greece', 'Piraeus Bank', 'Eurobank'],
  HR: ['Zagrebačka banka', 'PBZ', 'Erste banka'],
  IE: ['AIB', 'Bank of Ireland', 'PTSB'],
  IS: ['Landsbankinn', 'Arion banki', 'Íslandsbanki'],
  IT: ['Intesa Sanpaolo', 'UniCredit', 'BPER'],
  LU: ['Spuerkeess', 'BGL BNP Paribas', 'ING'],
  LV: ['Swedbank', 'SEB', 'Citadele'],
  MT: ['Bank of Valletta', 'HSBC Malta'],
  NL: ['ING', 'Rabobank', 'ABN AMRO'],
  NO: ['DNB', 'Nordea', 'SpareBank 1'],
  PT: ['Caixa Geral de Depósitos', 'Millennium bcp', 'Novo Banco'],
  RO: ['Banca Transilvania', 'BCR', 'BRD'],
  SE: ['Swedbank', 'Handelsbanken', 'SEB', 'Nordea'],
  SI: ['NLB', 'OTP banka']
};

/** Example banks for the PSD2 card: the company's own country's, or null when it has none listed. */
export function psd2ExampleBanks(country: string): readonly string[] | null {
  return PSD2_EXAMPLE_BANKS[upper(country)] ?? null;
}

/**
 * How far PSD2 reaches for this company: "home" when its own country's banks
 * are listed, "abroad" when PSD2 runs but not for its country (US, AU, JP,
 * GB, CH…), "off" when the server has no Enable Banking credentials.
 */
export type Psd2Reach = 'home' | 'abroad' | 'off';

export function psd2Reach(country: string, psd2: { available: boolean; countries: readonly string[] }): Psd2Reach {
  if (!psd2.available) return 'off';
  return psd2.countries.includes(upper(country)) ? 'home' : 'abroad';
}

/** Cards of the chooser: live connections, then the two file uploads. */
export type BankSource = 'psd2' | 'fio' | 'paypal' | 'stripe' | 'statement' | 'payouts';

/**
 * What the chooser offers. PSD2 stays on even for a country it cannot reach
 * (the company may hold an account in the EEA); the card then says so.
 * `statement` needs the bank write right, `payouts` the right to create
 * invoices and expenses (the payout import writes both).
 */
export function bankSourcesFor(
  country: string,
  psd2Available: boolean,
  can: { statement: boolean; payouts: boolean }
): BankSource[] {
  return [...bankProvidersFor(country, psd2Available), ...(can.statement ? (['statement'] as const) : []), ...(can.payouts ? (['payouts'] as const) : [])];
}

/** Which PSD2 card text a company reads: its banks by name, the "not your country" warning, or plain EEA. */
export function psd2CardText(country: string, reach: Psd2Reach): 'examples' | 'abroad' | 'generic' {
  if (reach === 'abroad') return 'abroad';
  return psd2ExampleBanks(country) ? 'examples' : 'generic';
}

/** Hint texts that mention the Czech variable symbol or OSVČ read a neutral variant outside CZ / SK. */
export const bankCopyKey = (key: string, country: string): string => (isLegacyCountry(country) ? key : `${key}Generic`);
