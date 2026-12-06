import { countryPack } from './countries/index.js';
import type { CountryTaxDeadline, LocalizedText, Source, TaxDeadlineAudience } from './countries/types.js';
import type { VatStatus } from './vat-status.js';

/**
 * Tax calendar of a country pack (DE, AT, NL…), the counterpart of
 * `tax-deadlines.ts` for CZ/SK. A pack takes part when its `deadlines()`
 * cite a source and a `checked` date; unreviewed packs stay hidden, so a
 * wrong date never reaches a user just because a pack exists.
 *
 * Keys are `<country>.<kind>` in lower case (`de.vat_return_monthly`), stable
 * across years, so a user can mark one done or mute a whole kind.
 */
export interface PackTaxDeadline {
  /** `de.vat_return_monthly` */
  key: string;
  kind: string;
  /** ISO date, already moved to the next working day where the law says so. */
  date: string;
  daysLeft: number;
  title: LocalizedText;
  appliesTo?: string;
  audience: TaxDeadlineAudience;
  frequency?: CountryTaxDeadline['frequency'];
  source: Source;
  checked: string;
}

export interface PackTaxProfile {
  country: string;
  vatStatus: VatStatus;
  /** A company (GmbH, BV, AB…): no deadlines meant for sole traders. */
  legalEntity: boolean;
}

/**
 * Company and partnership forms of the pack countries, told from the end of
 * the registered name, so a GmbH or BV does not get sole-trader deadlines.
 * The German "e.K." is a sole trader and is deliberately left out.
 */
const PACK_LEGAL_FORM =
  /(\bg?GmbH|\bUG \(haftungsbeschränkt\)|\bAG|\bKG|\bOHG|\bB\.?\s?V\.?|\bN\.?\s?V\.?|\bAB|\bApS|\bA\/S|\bOyj?|\bOÜ|\bAS|\bSIA|\bUAB|\bS\.?à\s?r\.?\s?l\.?|\bSARL|\bS\.?A\.?|\bLtd\.?|\bLimited|\bp\.?l\.?c\.?)\s*$/i;

/** A company in one of the pack countries (GmbH, BV, AB, Oy, SIA, Ltd…), told from its registered name. */
export const isPackLegalEntityName = (legalName: string | null | undefined) => PACK_LEGAL_FORM.test((legalName ?? '').trim());

const reviewed = (d: CountryTaxDeadline): d is CountryTaxDeadline & { source: Source; checked: string } => !!d.source && !!d.checked;

/** True when the country has a reviewed tax calendar (CZ and SK use `tax-deadlines.ts` instead). */
export function hasPackTaxCalendar(country: string | null | undefined): boolean {
  const pack = countryPack(country ?? '');
  if (!pack?.deadlines || pack.code === 'CZ' || pack.code === 'SK') return false;
  const year = new Date().getFullYear();
  return pack.deadlines(year).some(reviewed);
}

/** Does a deadline concern this company? Non-registered businesses see only the `everyone` and sole-trader items. */
export function packDeadlineApplies(d: Pick<CountryTaxDeadline, 'audience'>, profile: Omit<PackTaxProfile, 'country'>): boolean {
  const audience = d.audience ?? 'vat';
  if (audience === 'sole_trader') return !profile.legalEntity;
  if (audience === 'everyone') return true;
  // An identified person (CZ term, used for EU-only registrations) files EU lists but no domestic return.
  if (audience === 'ec_sales_list') return profile.vatStatus !== 'non_payer';
  return profile.vatStatus === 'payer';
}

const startOfDay = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
const isoToUtc = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d);
};

/**
 * Reviewed deadlines of the company's country within `horizonDays`, soonest
 * first. Every filing frequency is listed (the app does not know which one
 * the tax office assigned); the user mutes the ones that do not apply.
 */
export function upcomingPackDeadlines(profile: PackTaxProfile, today = new Date(), horizonDays = 45): PackTaxDeadline[] {
  const pack = countryPack(profile.country);
  if (!pack?.deadlines || pack.code === 'CZ' || pack.code === 'SK') return [];
  const start = startOfDay(today);
  const out: PackTaxDeadline[] = [];
  for (const year of [today.getFullYear(), today.getFullYear() + 1]) {
    for (const d of pack.deadlines(year)) {
      if (!reviewed(d) || !packDeadlineApplies(d, profile)) continue;
      const daysLeft = Math.round((isoToUtc(d.date) - start) / 86_400_000);
      if (daysLeft < 0 || daysLeft > horizonDays) continue;
      out.push({
        key: `${pack.code.toLowerCase()}.${d.kind}`,
        kind: d.kind,
        date: d.date,
        daysLeft,
        title: d.title,
        ...(d.appliesTo ? { appliesTo: d.appliesTo } : {}),
        audience: d.audience ?? 'vat',
        ...(d.frequency ? { frequency: d.frequency } : {}),
        source: d.source,
        checked: d.checked,
      });
    }
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft || a.key.localeCompare(b.key));
}

/** The title in the UI locale: exact tag, then its language (de-CH → de), then English. */
export function localizedTitle(text: LocalizedText, locale: string): string {
  return text[locale] ?? text[locale.split('-')[0]!] ?? text.en;
}
