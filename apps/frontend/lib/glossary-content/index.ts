import { INDEXED_LOCALES, contentLocale } from '@/i18n/locales';
import { CS } from './cs';
import { DE } from './de';
import { EN } from './en';
import { ES } from './es';
import { FR } from './fr';
import { HU } from './hu';
import { IT } from './it';
import { NL } from './nl';
import { PL } from './pl';
import { PT } from './pt';
import { RO } from './ro';
import { SK } from './sk';
import { UK } from './uk';
import type { GlossaryText, GlossaryTexts } from './types';

export type { GlossaryText } from './types';

const TEXTS: Record<string, GlossaryTexts> = { cs: CS, sk: SK, en: EN, de: DE, pl: PL, uk: UK, hu: HU, ro: RO, fr: FR, es: ES, it: IT, nl: NL, pt: PT };

/** Indexed languages with glossary texts of their own. */
export const GLOSSARY_LOCALES: readonly string[] = INDEXED_LOCALES.filter((l) => l in TEXTS);

const textsOf = (locale: string): GlossaryTexts | undefined => TEXTS[locale] ?? TEXTS[contentLocale(locale)];

/** The term's text in `locale`, or undefined where it has none (a Czech-only term in Slovak). A locale without texts of its own reads English. */
export function glossaryText(locale: string, slug: string): GlossaryText | undefined {
  return textsOf(locale)?.[slug];
}

/** All texts of one language, keyed by slug. */
export function glossaryTexts(locale: string): GlossaryTexts {
  return textsOf(locale) ?? {};
}
