import { isLegacyCountry } from '@faktur/cz-compliance';
import { countryPageLocales, isLivePackCountry, sortCountries } from '@/lib/tool-countries';

/**
 * The crypto tax guide (`/guides/crypto-tax`) and its country pages
 * (`/guides/crypto-tax/<cc>`). The texts live in the message files under
 * `tools.guides.items.cryptoTax.countries.<CC>`; this file holds what is not
 * prose: which countries have a page, the date each was checked against
 * the law, and the official sources it was checked against.
 *
 * Only countries whose rules were read in the law or on the tax
 * authority's own pages are here. A country without a verified page is left
 * out rather than filled in from secondary sources.
 */

export const CRYPTO_TAX_SLUG = 'crypto-tax';

/** When the general part of the guide was last checked. Move it only after re-reading the sources. */
export const CRYPTO_TAX_CHECKED = '2026-12-07';

/** Court of Justice of the EU, C-264/14 Hedqvist: exchanging bitcoin for money is VAT-exempt. */
export const HEDQVIST_URL = 'https://curia.europa.eu/juris/liste.jsf?num=C-264/14';

export interface CryptoSource {
  title: string;
  url: string;
}

export interface CryptoCountry {
  code: string;
  checked: string;
  /** UI languages the country text is written in, besides the English base. */
  written: readonly string[];
  sources: readonly CryptoSource[];
}

const RIS = 'https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004570&Paragraf=';

export const CRYPTO_COUNTRIES: readonly CryptoCountry[] = [
  {
    code: 'CZ',
    checked: '2026-12-07',
    written: ['cs', 'sk', 'en'],
    sources: [
      { title: 'Zákon č. 586/1992 Sb., o daních z příjmů (§ 4, § 10, § 16, § 38v)', url: 'https://www.zakonyprolidi.cz/cs/1992-586' },
      { title: 'Zákon č. 32/2025 Sb. (osvobození kryptoaktiv od 15. 2. 2025)', url: 'https://www.zakonyprolidi.cz/cs/2025-32' },
      {
        title: 'Finanční správa: KOOV 625/30.04.25, osvobození příjmů z převodu kryptoaktiv',
        url: 'https://financnisprava.gov.cz/assets/cs/prilohy/d-placeni-dani/Krypto-29_4_2026.pdf'
      },
      {
        title: 'GFŘ: Informace k daňovému posouzení transakcí s kryptoměnami (2022)',
        url: 'https://financnisprava.gov.cz/assets/cs/prilohy/d-seznam-dani/Info_kryptomeny_GFR.pdf'
      }
    ]
  },
  {
    code: 'SK',
    checked: '2026-12-07',
    written: ['cs', 'sk', 'en'],
    sources: [
      { title: 'Zákon č. 595/2003 Z. z. o dani z príjmov (§ 2, § 8, § 15, § 25b)', url: 'https://static.slov-lex.sk/static/SK/ZZ/2003/595/20260101.html' },
      { title: 'Zákon č. 580/2004 Z. z. o zdravotnom poistení (§ 10b, § 12, § 13)', url: 'https://static.slov-lex.sk/static/SK/ZZ/2004/580/20260701.html' },
      {
        title: 'Finančná správa: Príjmy z predaja kryptoaktív u nepodnikateľa',
        url: 'https://podpora.financnasprava.sk/293880-Pr%C3%ADjmy-z-predaja-kryproakt%C3%ADv--u-nepodnikate%C4%BEa-'
      }
    ]
  },
  {
    code: 'DE',
    checked: '2026-12-07',
    written: ['cs', 'sk', 'en', 'de'],
    sources: [
      { title: '§ 23 EStG (private Veräußerungsgeschäfte)', url: 'https://www.gesetze-im-internet.de/estg/__23.html' },
      { title: '§ 22 EStG (sonstige Einkünfte)', url: 'https://www.gesetze-im-internet.de/estg/__22.html' },
      { title: '§ 32a EStG (Einkommensteuertarif)', url: 'https://www.gesetze-im-internet.de/estg/__32a.html' },
      {
        title: 'BMF-Schreiben vom 6. März 2025: Einzelfragen zur ertragsteuerrechtlichen Behandlung bestimmter Kryptowerte',
        url: 'https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2025-03-06-einzelfragen-kryptowerte-bmf-schreiben.pdf?__blob=publicationFile&v=2'
      }
    ]
  },
  {
    code: 'AT',
    checked: '2026-12-07',
    written: ['cs', 'sk', 'en', 'de'],
    sources: [
      { title: '§ 27b EStG 1988 (Einkünfte aus Kryptowährungen)', url: `${RIS}27b` },
      { title: '§ 27a EStG 1988 (besonderer Steuersatz)', url: `${RIS}27a` },
      { title: '§ 31 EStG 1988 (Spekulationsgeschäfte)', url: `${RIS}31` },
      { title: '§ 124b EStG 1988 (Z 384, Inkrafttreten)', url: `${RIS}124b` },
      { title: 'BMF: Steuerliche Behandlung von Kryptowährungen', url: 'https://www.bmf.gv.at/themen/steuern/sparen-veranlagen/steuerliche-behandlung-von-kryptowaehrungen.html' }
    ]
  },
  {
    code: 'GB',
    checked: '2026-12-07',
    written: ['cs', 'sk', 'en'],
    sources: [
      { title: 'GOV.UK: Check if you need to pay tax when you sell cryptoassets', url: 'https://www.gov.uk/guidance/check-if-you-need-to-pay-tax-when-you-sell-cryptoassets' },
      { title: 'GOV.UK: Check if you need to pay tax when you receive cryptoassets', url: 'https://www.gov.uk/guidance/check-if-you-need-to-pay-tax-when-you-receive-cryptoassets' },
      { title: 'GOV.UK: Capital Gains Tax rates', url: 'https://www.gov.uk/capital-gains-tax/rates' },
      { title: 'GOV.UK: Capital Gains Tax allowances', url: 'https://www.gov.uk/capital-gains-tax/allowances' }
    ]
  },
  {
    code: 'US',
    checked: '2026-12-07',
    written: ['cs', 'sk', 'en'],
    sources: [
      { title: 'IRS: Digital assets', url: 'https://www.irs.gov/filing/digital-assets' },
      { title: 'IRS: Frequently asked questions on virtual currency transactions', url: 'https://www.irs.gov/individuals/international-taxpayers/frequently-asked-questions-on-virtual-currency-transactions' },
      { title: 'IRS: Topic no. 409, Capital gains and losses', url: 'https://www.irs.gov/taxtopics/tc409' },
      { title: 'IRS: Revenue Ruling 2023-14 (staking rewards)', url: 'https://www.irs.gov/pub/irs-drop/rr-23-14.pdf' }
    ]
  }
];

export function getCryptoCountry(code: string): CryptoCountry | undefined {
  return CRYPTO_COUNTRIES.find((c) => c.code === code.toUpperCase());
}

/**
 * Whether a country page answers. Czechia and Slovakia always do; a pack
 * country only while it is live (EXTRA_COUNTRIES), the same predicate the
 * sitemap, the hub table and the site search use, so none of them points
 * at a 404.
 */
export function isCryptoCountryLive(code: string): boolean {
  const c = getCryptoCountry(code);
  return !!c && (isLegacyCountry(c.code) || isLivePackCountry(c.code));
}

/** The live country pages, CZ and SK first, the rest by name in `locale`. */
export function liveCryptoCountries(locale: string): CryptoCountry[] {
  const codes = sortCountries(
    CRYPTO_COUNTRIES.filter((c) => isCryptoCountryLive(c.code)).map((c) => c.code),
    locale
  );
  return codes.map((c) => getCryptoCountry(c)!);
}

/**
 * Languages a country page is indexed in: English plus the country's own
 * languages, like the country calculator pages (Czech for CZ, Slovak for
 * SK, the pack's languages otherwise), and only those the text is
 * actually written in. Every other language serves the page with
 * `noindex,follow`.
 */
export function cryptoCountryLocales(code: string): string[] {
  const c = getCryptoCountry(code);
  if (!c) return [];
  const own = c.code === 'CZ' ? ['cs', 'en'] : c.code === 'SK' ? ['sk', 'en'] : countryPageLocales(c.code);
  return own.filter((l) => c.written.includes(l));
}

export function cryptoCountryPath(code: string): string {
  return `/guides/${CRYPTO_TAX_SLUG}/${code.toLowerCase()}`;
}

/** Sitemap entries of the live country pages, in the languages they are indexed in. */
export function cryptoCountrySitemapEntries(): { path: string; locales: string[] }[] {
  return CRYPTO_COUNTRIES.filter((c) => isCryptoCountryLive(c.code))
    .map((c) => ({ path: cryptoCountryPath(c.code), locales: cryptoCountryLocales(c.code) }))
    .filter((e) => e.locales.length > 0);
}
