import { countryPack, localized, packDeadlineLabel, type LocalizedText, type TaxIdSpec } from '@faktur/cz-compliance';

/** A next-intl translator of one namespace (server `getTranslations` or client `useTranslations`). */
export interface Translate {
  (key: string, values?: Record<string, string | number>): string;
  has(key: string): boolean;
}

/** Latin script only: a native term in Japanese, Korean, Thai or Greek tells a reader of a cs/sk/en page nothing. */
const LATIN = /^[\p{Script=Latin}\p{N}\p{P}\p{S}\s]+$/u;

/**
 * The tax as a word inside a sentence of the page: the page language's own
 * word for a VAT ("DPH", "VAT"), else the official acronym (GST, GST/HST).
 * `t` is the `packDeadlines` namespace.
 */
export function packTaxWord(t: Translate, code: string): string {
  const tax = countryPack(code)?.indirectTax;
  if (!tax || tax.kind === 'vat' || tax.kind === 'none') return t('taxWord.vat');
  if (tax.kind === 'sales_tax') return t('taxWord.sales_tax');
  return tax.name.en;
}

/**
 * The tax name for a column heading or a total: the page language's word,
 * with the local short name where the country uses its own ("DPH (MWST)").
 */
export function packTaxName(t: Translate, code: string): string {
  const pack = countryPack(code);
  const word = packTaxWord(t, code);
  const own = pack?.locales.map((l) => pack.indirectTax.shortName?.[l.split('-')[0]!]).find(Boolean);
  return own && own !== word ? `${word} (${own})` : word;
}

/** The label in the country's own language when it is written in Latin script, else the English one. */
export function nativeText(text: LocalizedText, locales: readonly string[]): string {
  for (const l of locales) {
    const v = text[l] ?? text[l.split('-')[0]!];
    if (v) return LATIN.test(v) ? v : text.en;
  }
  return text.en;
}

/**
 * A tax ID's label on a cs/sk/en page: what the number is in the page
 * language, then the official local name ("Číslo v obchodním rejstříku
 * (Handelsregisternummer)"). The local name is left out when it is in a
 * script the reader cannot use or says the same thing. `t` is the
 * `countrySample` namespace.
 */
export function packTaxIdLabel(t: Translate, tDeadlines: Translate, code: string, spec: Pick<TaxIdSpec, 'kind' | 'term' | 'label'>): string {
  const pack = countryPack(code);
  const term = spec.term ?? (spec.kind === 'other' ? null : spec.kind);
  const native = pack ? nativeText(spec.label, pack.locales) : spec.label.en;
  if (!term) return native;
  const generic = t(`idTerms.${term}`, { tax: packTaxWord(tDeadlines, code) });
  // An own label in a non-Latin script was replaced by the English one, which is only our gloss.
  const ownScript = pack?.locales.some((l) => l.split('-')[0] !== 'en' && spec.label[l.split('-')[0]!] && !LATIN.test(spec.label[l.split('-')[0]!]!));
  if (ownScript || native.toLowerCase() === generic.toLowerCase()) return generic;
  return `${generic} (${native.replace(/\s*\(([^)]*)\)/g, ', $1')})`;
}

export interface PackDeadlineText {
  title: string;
  /** Who the date concerns, in the page language; none when the title says it all. */
  note?: string;
  /** False when the pack's own title is printed (a kind without a structured label). */
  translated: boolean;
}

/**
 * A pack deadline in the page language, one format for every country:
 * "Form (native term) for 2025, frequency – variant (native term)", e.g.
 * "Přiznání k DPH (MWST-Abrechnung), pololetně – metoda paušální sazby
 * (Saldosteuersatz)". The note (`appliesTo`) goes on its own line, so no
 * brackets end up nested. `t` is the `packDeadlines` namespace.
 */
export function packDeadlineText(
  t: Translate,
  locale: string,
  code: string,
  d: { kind: string; date: string; title: LocalizedText; appliesTo?: string | LocalizedText }
): PackDeadlineText {
  const label = packDeadlineLabel(code, d.kind);
  if (!label) {
    const note = d.appliesTo ? (typeof d.appliesTo === 'string' ? d.appliesTo : localized(d.appliesTo, locale)) : undefined;
    return { title: localized(d.title, locale), ...(note ? { note } : {}), translated: false };
  }
  let title = t(`forms.${label.form}`, { tax: packTaxWord(t, code) });
  // Same rule as the ID labels: a native term in a script the reader cannot use is left out.
  if (label.native && LATIN.test(label.native)) title += ` (${label.native})`;
  if (label.previousYear) title += ` ${t('year', { year: Number(d.date.slice(0, 4)) - 1 })}`;
  if (label.frequency) title += `, ${t(`frequency.${label.frequency}`)}`;
  if (label.variant) title += ` – ${t(`variants.${label.variant}`)}${label.variantNative ? ` (${label.variantNative})` : ''}`;
  const noteKey = `notes.${code.toLowerCase()}.${d.kind}`;
  const note = !label.noNote && t.has(noteKey) ? t(noteKey) : undefined;
  return { title, ...(note ? { note } : {}), translated: true };
}
