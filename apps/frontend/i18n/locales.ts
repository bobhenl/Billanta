/**
 * Every UI language and what the rest of the site needs to know about it.
 * Kept free of next-intl imports so middleware, sitemap and plain helpers
 * can read it.
 *
 * `indexed`: whether search engines may index the locale. A locale whose
 * catalog is still partly English (see i18n/messages.ts) is served, but its
 * pages are `noindex` (X-Robots-Tag from middleware.ts and the page
 * metadata), it is left out of hreflang alternates, the sitemap and
 * llms.txt. Flip it to true once the translation is complete and reviewed.
 *
 * `intl`: the BCP 47 tag for Intl formatting and speech recognition, where
 * a bare language code would pick the wrong region.
 */
export const LOCALE_INFO = {
  cs: { name: 'Čeština', intl: 'cs-CZ', indexed: true },
  sk: { name: 'Slovenčina', intl: 'sk-SK', indexed: true },
  en: { name: 'English', intl: 'en-GB', indexed: true },
  de: { name: 'Deutsch', intl: 'de-DE', indexed: true },
  pl: { name: 'Polski', intl: 'pl-PL', indexed: true },
  uk: { name: 'Українська', intl: 'uk-UA', indexed: true },
  hu: { name: 'Magyar', intl: 'hu-HU', indexed: true },
  ro: { name: 'Română', intl: 'ro-RO', indexed: true },
  fr: { name: 'Français', intl: 'fr-FR', indexed: true },
  es: { name: 'Español', intl: 'es-ES', indexed: true },
  it: { name: 'Italiano', intl: 'it-IT', indexed: true },
  nl: { name: 'Nederlands', intl: 'nl-NL', indexed: true },
  pt: { name: 'Português', intl: 'pt-PT', indexed: true },
  sv: { name: 'Svenska', intl: 'sv-SE', indexed: false },
  da: { name: 'Dansk', intl: 'da-DK', indexed: false },
  fi: { name: 'Suomi', intl: 'fi-FI', indexed: false },
  et: { name: 'Eesti', intl: 'et-EE', indexed: false },
  lv: { name: 'Latviešu', intl: 'lv-LV', indexed: false },
  lt: { name: 'Lietuvių', intl: 'lt-LT', indexed: false },
  ja: { name: '日本語', intl: 'ja-JP', indexed: false }
} as const satisfies Record<string, { name: string; intl: string; indexed: boolean }>;

export type AppLocale = keyof typeof LOCALE_INFO;

/** Locales with a complete catalog of their own; the rest fall back to English key by key. */
export const FULL_LOCALES = ['cs', 'sk', 'en'] as const satisfies readonly AppLocale[];
export type FullLocale = (typeof FULL_LOCALES)[number];

/**
 * The switch for the newer locales: off unless `NEXT_PUBLIC_EXTRA_LOCALES`
 * names them (`de,pl`) or says `all`. A switched-off locale is not routed
 * (its URLs 404), not in the language switcher and not in the sitemap.
 * NEXT_PUBLIC_ because middleware needs it too: it is read at build time,
 * so changing it means a rebuild.
 */
function enabledLocales(): AppLocale[] {
  const raw = (process.env.NEXT_PUBLIC_EXTRA_LOCALES ?? '').toLowerCase();
  const extra = raw.trim() === 'all' ? null : new Set(raw.split(',').map((l) => l.trim()));
  const all = Object.keys(LOCALE_INFO) as AppLocale[];
  return all.filter((l) => (FULL_LOCALES as readonly string[]).includes(l) || !extra || extra.has(l));
}

export const LOCALES = enabledLocales();

/** `cs|sk|en|…` for path regexes. next.config.mjs and public/sw.js keep their own copy of every code. */
export const LOCALE_PATTERN = LOCALES.join('|');

export const INDEXED_LOCALES: readonly AppLocale[] = LOCALES.filter((l) => LOCALE_INFO[l].indexed);

export function isIndexedLocale(locale: string): boolean {
  return (INDEXED_LOCALES as readonly string[]).includes(locale);
}

/**
 * The locale to read hand-written content in (glossary texts, school
 * lessons, OG section labels and the like, which exist in cs/sk/en only):
 * the locale itself when it has one, English otherwise.
 */
export function contentLocale(locale: string): FullLocale {
  return (FULL_LOCALES as readonly string[]).includes(locale) ? (locale as FullLocale) : 'en';
}

/** BCP 47 tag with region for Intl and the Web Speech API. */
export function intlLocale(locale: string): string {
  return LOCALE_INFO[locale as AppLocale]?.intl ?? LOCALE_INFO.cs.intl;
}

/** `/de/...` → 'de' when that is a locale that must not be indexed. */
export function unindexedLocaleOfPath(pathname: string): AppLocale | null {
  const first = pathname.split('/')[1] ?? '';
  return (LOCALES as readonly string[]).includes(first) && !isIndexedLocale(first) ? (first as AppLocale) : null;
}
