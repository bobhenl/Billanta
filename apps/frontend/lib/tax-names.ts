import { countryPack, localized } from '@faktur/cz-compliance';

/**
 * A country's consumption tax as it reads in a sentence of the page
 * language. Most packs name only English and their own languages, so a
 * Czech or Slovak sentence would get "Faktura s Sales tax". The rule:
 *
 * - An acronym, or an acronym with the local name (VAT, GST, "VAT
 *   (Umsatzsteuer)", "VAT (MWST)"), stays as the pack's name in every
 *   language. Czech and Slovak do not decline it, and "DPH" is not used for
 *   a foreign tax: it reads as the Czech one.
 * - A descriptive name (US "Sales tax", JP "Consumption tax") is translated
 *   into Czech and Slovak with the English term in brackets, "daň z prodeje
 *   (sales tax)", and declined. The forms live in `taxNames` in the messages
 *   (`TaxPhrases`), so the sentence picks the case it needs: {tax} (nominative
 *   and accusative), {taxGen}, {taxDat}, {taxIns}.
 * - Inside an English, Czech or Slovak sentence the first letter is lower
 *   case unless the name starts with an acronym ("sales tax", but "VAT",
 *   "GST"). Other languages keep the pack's spelling (German nouns stay
 *   capitalised).
 *
 * Labels that stand alone (a link, a column heading) use `taxLabel`, the
 * nominative with a capital letter.
 */

export type TaxCase = 'tax' | 'taxGen' | 'taxDat' | 'taxIns';
export type TaxForms = Record<TaxCase, string>;
type PhraseKey = 'salesTax' | 'consumptionTax';
/** `taxNames` from messages/<lang>.json. */
export type TaxPhrases = Record<PhraseKey, { nom: string; gen: string; dat: string; ins: string }>;

const EMPTY: TaxForms = { tax: '', taxGen: '', taxDat: '', taxIns: '' };

function phraseKey(country: string): PhraseKey | null {
  const tax = countryPack(country)?.indirectTax;
  if (!tax) return null;
  if (tax.kind === 'sales_tax') return 'salesTax';
  if (tax.name.en.trim().toLowerCase() === 'consumption tax') return 'consumptionTax';
  return null;
}

const LOWER_NOUNS = new Set(['en', 'cs', 'sk']);
const inSentence = (name: string, lang: string) =>
  LOWER_NOUNS.has(lang) && /^\p{Lu}\p{Ll}/u.test(name) ? name[0]!.toLowerCase() + name.slice(1) : name;

/** All case forms of the country's tax for `lang`; empty strings for a country without one. */
export function taxForms(country: string, lang: string, phrases: TaxPhrases): TaxForms {
  const pack = countryPack(country);
  if (!pack || pack.indirectTax.kind === 'none') return EMPTY;
  const key = phraseKey(country);
  if (key && (lang === 'cs' || lang === 'sk')) {
    const p = phrases[key];
    return { tax: p.nom, taxGen: p.gen, taxDat: p.dat, taxIns: p.ins };
  }
  const name = inSentence(localized(pack.indirectTax.name, lang), lang);
  return { tax: name, taxGen: name, taxDat: name, taxIns: name };
}

/** The tax's name standing alone, capitalised: "Daň z prodeje (sales tax)", "GST", "VAT (MWST)". Null without a tax. */
export function taxLabel(country: string, lang: string, phrases: TaxPhrases): string | null {
  const { tax } = taxForms(country, lang, phrases);
  return tax ? tax[0]!.toUpperCase() + tax.slice(1) : null;
}

/**
 * Message values for a text about the country's tax: every case, and {Tax}
 * capitalised for a text that starts with it ("{Tax} rate on each line").
 * `fallback` (this language's "tax") fills them where the country has none.
 */
export function taxValues(country: string, lang: string, phrases: TaxPhrases, fallback: string): TaxForms & { Tax: string } {
  const forms = taxForms(country, lang, phrases);
  const f = forms.tax ? forms : { tax: fallback, taxGen: fallback, taxDat: fallback, taxIns: fallback };
  return { ...f, Tax: f.tax.slice(0, 1).toUpperCase() + f.tax.slice(1) };
}
