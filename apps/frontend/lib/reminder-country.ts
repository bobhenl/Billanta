import { homeCurrencyForCountry } from '@faktur/cz-compliance';

/**
 * What the payment reminder generator changes for a visitor outside Czechia
 * and Slovakia. The letters in `reminderGenerator.letter` cite Czech or
 * Slovak statutory interest and recovery fees; no country pack says what the
 * rules are elsewhere, so such a visitor gets the letters from
 * `countryAware.reminders.letter`, which leave the figures to their contract
 * and law. The polite reminder names no law and stays the same everywhere.
 */

const LOCAL = new Set(['CZ', 'SK']);

export type ReminderLetterKind = 'reminder' | 'demand' | 'preAction';
export type ReminderTone = 'polite' | 'firm';

export function usesLocalLetters(country: string): boolean {
  return LOCAL.has(country.trim().toUpperCase());
}

/** Key in `countryAware.reminders.letter`, or null where the page language's letter is fine as it is. */
export function neutralLetterKey(kind: ReminderLetterKind, tone: ReminderTone): 'reminderFirm' | 'demandPolite' | 'demandFirm' | null {
  if (kind === 'reminder') return tone === 'firm' ? 'reminderFirm' : null;
  if (kind === 'demand') return tone === 'firm' ? 'demandFirm' : 'demandPolite';
  return null;
}

/** The visitor's own currency first; CZK is offered only to Czechia and Slovakia. */
export function reminderCurrencies(country: string): string[] {
  const home = homeCurrencyForCountry(country);
  return [...new Set(usesLocalLetters(country) ? [home, 'CZK', 'EUR'] : [home, 'EUR', 'USD'])];
}
