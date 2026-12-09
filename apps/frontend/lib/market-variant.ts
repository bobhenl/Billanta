/**
 * Which country variant of a public page a request gets, decided in
 * middleware.ts before the page renders, so the first HTML already shows the
 * visitor's country instead of switching after load.
 *
 * Every public page lives under an internal segment,
 * `app/[locale]/[marketCountry]/(marketing)/…`. The middleware rewrites
 * `/en/pricing` to `/en/US/pricing` for a visitor in the United States; the
 * address bar, the canonical, hreflang and the sitemap keep `/en/pricing`.
 * Each (locale, country) pair is its own ISR entry: the locale's default
 * country is prerendered at build time, the others render on their first
 * visit and are then cached like any other page.
 *
 * Only the layout reads the segment, and only to hand the country to the
 * client provider (components/marketing-country.tsx). Pages, metadata and
 * structured data never see it, so the canonical, hreflang and JSON-LD of a
 * URL are the same bytes in every variant. They describe the locale's
 * default country, which is the variant a crawler gets (see `fitsLocale`
 * and `marketDefaultCountry`).
 *
 * Pure and free of the country packs: the middleware runs on the edge
 * runtime, where the packs (several MB) would load on every request. The
 * pack data the rules need is copied into `PACK_LANGUAGES`, and
 * lib/market-variant.test.ts checks it against @faktur/cz-compliance.
 */
import { cleanCountry, resolveMarketingCountry } from './marketing-country';

/** The route segment's name (`app/[locale]/[marketCountry]`). */
export const MARKET_SEGMENT = 'marketCountry';

/**
 * The languages of each country pack, as `countryPack(code).locales` lists
 * them (region dropped, duplicates removed). CZ and SK have no pack.
 */
export const PACK_LANGUAGES: Readonly<Record<string, readonly string[]>> = {
  AE: ['ar', 'en'],
  AT: ['de', 'en'],
  AU: ['en'],
  BE: ['nl', 'fr', 'de', 'en'],
  BG: ['bg', 'en'],
  BH: ['ar', 'en'],
  CA: ['en', 'fr'],
  CH: ['de', 'fr', 'it', 'en'],
  CY: ['el', 'en'],
  DE: ['de', 'en'],
  DK: ['da', 'en'],
  EE: ['et', 'en'],
  ES: ['es', 'en'],
  FI: ['fi', 'sv', 'en'],
  FR: ['fr', 'en'],
  GB: ['en'],
  GR: ['el', 'en'],
  HK: ['zh', 'en'],
  HR: ['hr', 'en'],
  HU: ['hu', 'en'],
  IE: ['en'],
  IS: ['en'],
  IT: ['it', 'en'],
  JP: ['ja', 'en'],
  KR: ['ko', 'en'],
  LI: ['de', 'en'],
  LT: ['lt', 'en'],
  LU: ['fr', 'de', 'en'],
  LV: ['lv', 'en'],
  MT: ['en', 'mt'],
  NL: ['nl', 'en'],
  NO: ['en'],
  NZ: ['en'],
  OM: ['ar', 'en'],
  PL: ['pl', 'en'],
  PT: ['pt', 'en'],
  QA: ['ar', 'en'],
  RO: ['ro', 'en'],
  SA: ['ar', 'en'],
  SE: ['sv', 'en'],
  SG: ['en'],
  SI: ['sl', 'en'],
  TH: ['th', 'en'],
  US: ['en']
};

/**
 * The countries the public site offers: CZ and SK, then the packs
 * EXTRA_COUNTRIES opens (`PL,DE` or `all`), sorted. The same list as
 * `openPackCountries()` builds from the packs (lib/open-countries.ts); the
 * test holds the two together.
 */
export function openMarketCountries(extra: string | null | undefined): string[] {
  const raw = (extra ?? '').trim();
  const packs = Object.keys(PACK_LANGUAGES);
  const wanted = raw.toLowerCase() === 'all' ? packs : raw.split(',').map((c) => c.trim().toUpperCase());
  return ['CZ', 'SK', ...packs.filter((c) => wanted.includes(c)).sort()];
}

const lang = (locale: string) => locale.toLowerCase().split('-')[0] ?? '';

/** The country each language is first of all; the same table as `defaultCountryFor` in cz-compliance. */
const OWN_COUNTRY: Readonly<Record<string, string>> = {
  cs: 'CZ',
  sk: 'SK',
  de: 'DE',
  nl: 'NL',
  pl: 'PL',
  hu: 'HU',
  ro: 'RO',
  fr: 'FR',
  es: 'ES',
  it: 'IT',
  pt: 'PT'
};

/**
 * The English pages open on the United States. Googlebot crawls mostly from
 * US addresses and sends no cookie, so with the geo rule below it is served
 * the US variant of /en; the metadata and structured data describe the
 * default country, and with US first they describe the variant the crawler
 * actually reads. It is also the largest English-speaking market. A visitor
 * from Britain or Ireland still gets their own country through the geo rule.
 * (cz-compliance's `defaultCountryFor` keeps Britain first for the app's own
 * pickers; this order is the public site's only.)
 */
const ENGLISH_ORDER = ['US', 'GB', 'AU', 'IE', 'NZ', 'CA'];

/**
 * The country a locale's pages render when nothing better is known, out of
 * the offered `countries`. Same rules as cz-compliance's `defaultCountryFor`
 * (the language's own country, else the first pack whose first language it
 * is, else CZ), except for the English order above.
 */
export function marketDefaultCountry(locale: string, countries: readonly string[]): string {
  const codes = countries.map((c) => c.toUpperCase());
  const l = lang(locale);
  const own = OWN_COUNTRY[l];
  if (own && codes.includes(own)) return own;
  const speaks = (code: string) => PACK_LANGUAGES[code]?.[0] === l;
  const ordered = l === 'en' ? [...ENGLISH_ORDER.filter((c) => codes.includes(c)), ...codes] : codes;
  return ordered.find((c) => c !== 'CZ' && c !== 'SK' && speaks(c)) ?? (codes.includes('CZ') ? 'CZ' : (codes[0] ?? 'CZ'));
}

/**
 * Whether a country the CDN reports may pick the variant of a page in
 * `locale`: only when people there read that language. A visitor in the US
 * on /cs is most likely Czech, and a crawler from the US must get /cs, /sk
 * and /de in their own country, or the Czech page would be indexed with
 * dollar prices. English is read everywhere, so /en follows every country.
 * Czech and Slovak are the two languages without a pack; each fits only its
 * own country.
 */
export function fitsLocale(locale: string, country: string): boolean {
  const l = lang(locale);
  const code = country.toUpperCase();
  if (l === 'en') return true;
  if (code === 'CZ' || code === 'SK') return OWN_COUNTRY[l] === code;
  return PACK_LANGUAGES[code]?.includes(l) ?? false;
}

/**
 * The public site's top-level sections: the folders of
 * `app/[locale]/[marketCountry]/(marketing)`. Only these paths (and the
 * locale's home) get a country variant; the dashboard, sign-in and token
 * pages are left alone. The test compares the list with the folders.
 */
export const MARKETING_SECTIONS: ReadonlySet<string> = new Set([
  'about',
  'accountants',
  'blog',
  'calculators',
  'changelog',
  'compare',
  'contact',
  'create-invoice',
  'demo',
  'developers',
  'dictate-invoice',
  'directory',
  'events',
  'features',
  'feedback',
  'for-accountants',
  'for-assistants',
  'for-banks',
  'for-communities',
  'for-courses',
  'for-coworkings',
  'for-creators',
  'for-expats',
  'for-hosting',
  'for-owners',
  'for-partners',
  'for-schools',
  'for-sellers',
  'glossary',
  'guides',
  'invoice-templates',
  'invoicing',
  'invoicing-for-advanced',
  'invoicing-for-beginners',
  'invoicing-in',
  'legal',
  'partners',
  'payment-reminder-templates',
  'pricing',
  'search',
  'security',
  'switch',
  'tax-return-basis',
  'team-roles',
  'your-first-invoice'
]);

/**
 * Route handlers that stay outside the segment (`app/[locale]/partners/go`):
 * the partner click counter answers the same for everyone.
 */
const OUTSIDE = /^\/partners\/go(?:\/|$)/;

export type MarketRequest = {
  pathname: string;
  /** Locales this build routes. */
  locales: readonly string[];
  /** The `billanta_country` cookie: the visitor's own pick. */
  cookie?: string | null;
  /** The CDN's country header (`cf-ipcountry`). */
  header?: string | null;
  /** EXTRA_COUNTRIES. */
  extra?: string | null;
};

/**
 * The internal path a public page is rendered from, or null for a path that
 * has no country variant. The country is the visitor's pick, else the CDN
 * country when it fits the locale's language, else the locale's default.
 */
export function marketRewrite(req: MarketRequest): { pathname: string; country: string } | null {
  const match = req.pathname.match(/^\/([^/]+)(\/[^/]*)?(\/.*)?$/);
  if (!match || !req.locales.includes(match[1]!)) return null;
  const locale = match[1]!;
  const section = (match[2] ?? '').slice(1);
  const rest = `${match[2] ?? ''}${match[3] ?? ''}`;
  if (section && !MARKETING_SECTIONS.has(section)) return null;
  if (OUTSIDE.test(rest)) return null;
  const supported = openMarketCountries(req.extra);
  const header = cleanCountry(req.header);
  const { country } = resolveMarketingCountry({
    cookie: req.cookie,
    header: header && fitsLocale(locale, header) ? header : null,
    localeDefault: marketDefaultCountry(locale, supported),
    supported
  });
  return { pathname: `/${locale}/${country}${rest === '/' ? '' : rest}`, country };
}

/**
 * `usePathname()` without the internal segment. On the server a rewritten
 * page sees its internal path (`/US/pricing` once the locale is stripped),
 * the browser the public one (`/pricing`); both must print the same links,
 * or hydration fails. Public paths never start with an upper-case pair.
 */
export function stripMarketSegment(pathname: string): string {
  const stripped = pathname.replace(/^\/[A-Z]{2}(?=\/|$)/, '');
  return stripped || '/';
}
