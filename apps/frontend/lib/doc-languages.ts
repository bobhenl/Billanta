import { DOCUMENT_LANGUAGE_NAMES, type DocumentLanguage } from '@faktur/cz-compliance';

/**
 * A document language's name in a picker. Czech, Slovak and English keep
 * their translated names from the messages ("čeština", "Czech"); the other
 * document languages show in their own name ("Deutsch", "Polski"), which
 * reads right whatever the UI language is.
 */
export function docLanguageLabel(lang: DocumentLanguage, translated: (lang: 'cs' | 'sk' | 'en') => string): string {
  return lang === 'cs' || lang === 'sk' || lang === 'en' ? translated(lang) : DOCUMENT_LANGUAGE_NAMES[lang];
}
