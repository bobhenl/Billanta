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
const CRA = 'https://www.canada.ca/en/revenue-agency/programs/about-canada-revenue-agency-cra/compliance/cryptocurrency-guide/';
const ATO = 'https://www.ato.gov.au/individuals-and-families/investments-and-assets/crypto-asset-investments/';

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
  },
  {
    code: 'CA',
    checked: '2026-12-07',
    written: ['cs', 'sk', 'en'],
    sources: [
      { title: 'CRA: Income from crypto-asset transactions', url: `${CRA}income-crypto-transactions.html` },
      { title: 'CRA: Income from crypto-asset mining and staking activities', url: `${CRA}income-crypto-mining-staking-activities.html` },
      { title: 'CRA: Books and records for crypto-asset transactions', url: `${CRA}books-records-crypto.html` },
      { title: 'CRA: Guide T4037, Capital gains', url: 'https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/t4037/capital-gains.html' },
      { title: 'Income Tax Act, section 38', url: 'https://laws-lois.justice.gc.ca/eng/acts/I-3.3/section-38.html' }
    ]
  },
  {
    code: 'AU',
    checked: '2026-12-07',
    written: ['cs', 'sk', 'en'],
    sources: [
      { title: 'ATO: How to work out and report CGT on crypto', url: `${ATO}how-to-work-out-and-report-cgt-on-crypto` },
      { title: 'ATO: Crypto asset as a personal use asset', url: `${ATO}crypto-asset-as-a-personal-use-asset` },
      { title: 'ATO: Crypto asset transactions', url: `${ATO}transactions-acquiring-and-disposing-of-crypto-assets/crypto-asset-transactions` },
      { title: 'ATO: Staking rewards and airdrops', url: `${ATO}transactions-acquiring-and-disposing-of-crypto-assets/staking-rewards-and-airdrops` },
      { title: 'ATO: CGT discount', url: 'https://www.ato.gov.au/individuals-and-families/investments-and-assets/capital-gains-tax/calculating-your-cgt/cgt-discount' },
      {
        title: 'ATO: Tax reform, reforming negative gearing and capital gains tax',
        url: 'https://www.ato.gov.au/about-ato/new-legislation/in-detail/individuals/tax-reform-boosting-home-ownership-reforming-negative-gearing-and-capital-gains-tax'
      },
      { title: 'ATO: Keeping crypto records', url: `${ATO}keeping-crypto-records` }
    ]
  },
  {
    code: 'NL',
    checked: '2026-12-07',
    written: ['cs', 'sk', 'en', 'nl'],
    sources: [
      { title: 'Belastingdienst: Cryptovaluta', url: 'https://www.belastingdienst.nl/wps/wcm/connect/nl/werk-en-inkomen/content/cryptovaluta' },
      { title: 'Belastingdienst: Berekening box 3-inkomen 2026', url: 'https://www.belastingdienst.nl/wps/wcm/connect/nl/box-3/content/berekening-box-3-inkomen-2026' },
      { title: 'Belastingdienst: What is my actual return?', url: 'https://www.belastingdienst.nl/wps/wcm/connect/en/income-in-box-3/content/what-is-my-actual-return' },
      {
        title: 'Belastingdienst: Aangifte doen en belasting betalen met crypto’s',
        url: 'https://www.belastingdienst.nl/wps/wcm/connect/nl/werk-en-inkomen/content/aangifte-doen-en-belasting-betalen-met-cryptos'
      },
      {
        title: 'Kennisgroep Belastingdienst KG:202:2023:12, cryptomunten uit een fork en box 3',
        url: 'https://kennisgroepen.belastingdienst.nl/publicaties/kg202202312-cryptomunten-ontstaan-uit-een-fork-en-box-3/'
      }
    ]
  },
  {
    code: 'IE',
    checked: '2026-12-07',
    written: ['cs', 'sk', 'en'],
    sources: [
      {
        title: 'Revenue: Tax and Duty Manual Part 02-01-03, Taxation of crypto-asset transactions',
        url: 'https://www.revenue.ie/en/tax-professionals/tdm/income-tax-capital-gains-tax-corporation-tax/part-02/02-01-03.pdf'
      },
      { title: 'Revenue: How to calculate CGT', url: 'https://www.revenue.ie/en/gains-gifts-and-inheritance/transfering-an-asset/how-to-calculate-cgt.aspx' },
      { title: 'Revenue: eBrief No. 142/26', url: 'https://www.revenue.ie/en/tax-professionals/ebrief/2026/no-1422026.aspx' },
      { title: 'Revenue: When and how do you pay and file CGT', url: 'https://www.revenue.ie/en/gains-gifts-and-inheritance/transfering-an-asset/when-and-how-do-you-pay-and-file-cgt.aspx' }
    ]
  },
  {
    code: 'SE',
    checked: '2026-12-07',
    written: ['cs', 'sk', 'en'],
    sources: [{ title: 'Skatteverket: Kryptovalutor', url: 'https://www.skatteverket.se/privat/skatter/vardepapper/andratillgangar/kryptovalutor.4.15532c7b1442f256bae11b60.html' }]
  },
  {
    code: 'DK',
    checked: '2026-12-07',
    written: ['cs', 'sk', 'en'],
    sources: [
      { title: 'Skattestyrelsen: Den juridiske vejledning, C.C.2.1.3.3.5.2 Kryptoaktiver', url: 'https://info.skat.dk/data.aspx?oid=2395613' },
      { title: 'Skattestyrelsen: Skat på handel med kryptovaluta', url: 'https://skat.dk/skole/investering/krypto' },
      { title: 'Skatteministeriet: Skattelovrådet, finansielle kryptoaktiver', url: 'https://skm.dk/media/5lwjf5qv/finansielle-kryptoaktiver.pdf' }
    ]
  },
  {
    code: 'FI',
    checked: '2026-12-07',
    written: ['cs', 'sk', 'en'],
    sources: [
      { title: 'Verohallinto: Kryptovarojen verotus (18.12.2025)', url: 'https://www.vero.fi/syventavat-vero-ohjeet/ohje-hakusivu/48411/kryptovarojen-verotus/' },
      { title: 'Vero: Virtual currencies', url: 'https://www.vero.fi/en/individuals/property/investments/virtual-currencies/' },
      { title: 'Vero: Pay tax on investments', url: 'https://www.vero.fi/en/individuals/property/investments/pay-tax-on-investments/' }
    ]
  },
  {
    code: 'CY',
    checked: '2026-12-07',
    written: ['cs', 'sk', 'en'],
    sources: [
      {
        title: 'Tax Department: FAQ on the taxation of gains from crypto-asset transactions from 01/01/2026',
        url: 'https://www.gov.cy/mof-tax/documents/forologisi-kerdon-apo-synallages-se-kryptostoicheia/sychnes-erotiseis-anaforika-me-ti-forologisi-kerdon-apo-synallages-se-kryptostoicheia-apo-01-01-2026/'
      },
      {
        title: 'Tax Department: 2026 tax reform, income tax (N. 244(Ι)/2025)',
        url: 'https://www.gov.cy/media/sites/167/2026/03/2026-%CE%A6%CE%BF%CF%81%CE%9C%CE%B5%CF%84%CE%B1%CF%81%CF%81%CF%8D%CE%B8%CE%BC%CE%B9%CF%83%CE%B7-%CE%A6%CF%8C%CF%81%CE%BF%CF%82-%CE%95%CE%B9%CF%83%CE%BF%CE%B4%CE%AE%CE%BC%CE%B1%CF%84%CE%BF%CF%82.pdf'
      }
    ]
  },
  {
    code: 'EE',
    checked: '2026-12-07',
    written: ['cs', 'sk', 'en'],
    sources: [
      { title: 'Estonian Tax and Customs Board: Crypto-assets', url: 'https://www.emta.ee/en/private-client/taxes-and-payment/taxable-income/crypto-assets' },
      { title: 'Maksu- ja Tolliamet: Krüptovara', url: 'https://emta.ee/eraklient/maksud-ja-tasumine/maksustatavad-tulud/kruptovara' },
      {
        title: 'Maksu- ja Tolliamet: Krüptotehingute deklareerimisel veendu, kas teenusepakkujal oli MiCA tegevusluba',
        url: 'https://www.emta.ee/uudised/kruptotehingute-deklareerimisel-veendu-kas-teenusepakkujal-oli-mica-tegevusluba'
      },
      { title: 'Maksu- ja Tolliamet: Maksumuudatused 2026', url: 'https://www.emta.ee/uudised/maksumuudatused-2026' }
    ]
  },
  {
    code: 'LV',
    checked: '2026-12-07',
    written: ['cs', 'sk', 'en'],
    sources: [
      { title: 'VID: Metodiskais materiāls, Ienākums no kriptoaktīvu pārdošanas (13.05.2026)', url: 'https://vid.gov.lv/lv/media/31958/download?attachment=' },
      { title: 'VID: Fiziskas personas darbības ar kriptoaktīviem', url: 'https://www.vid.gov.lv/lv/fiziskas-personas-darbibas-ar-kriptoaktiviem' },
      { title: 'Likums “Par iedzīvotāju ienākuma nodokli”', url: 'https://likumi.lv/ta/id/56880-par-iedzivotaju-ienakuma-nodokli' }
    ]
  },
  {
    code: 'LU',
    checked: '2026-12-07',
    written: ['cs', 'sk', 'en', 'de'],
    sources: [
      {
        title: 'ACD: Circulaire L.I.R. n° 14/5 – 99/3 – 99bis/3 du 26 juillet 2018 (monnaies virtuelles)',
        url: 'https://impotsdirects.public.lu/dam-assets/fr/legislation/legi18/circulaireLIR14-5-99-3-99bis-3du26072018.pdf'
      }
    ]
  },
  {
    code: 'MT',
    checked: '2026-12-07',
    written: ['cs', 'sk', 'en'],
    sources: [
      {
        title: 'MTCA: Guidelines on the income tax treatment of transactions or arrangements involving DLT assets (1 November 2018)',
        url: 'https://mtca.gov.mt/docs/default-source/documents/guidelines--dlts-income-tax.pdf?sfvrsn=c74e28fc_1'
      },
      { title: 'MTCA: Tax guidelines', url: 'https://mtca.gov.mt/personal-tax/legal-and-technical/tax-guidelines' },
      { title: 'MTCA: Tax return cycle', url: 'https://mtca.gov.mt/personal-tax/individual/tax-return-cycle' }
    ]
  },
  {
    code: 'NZ',
    checked: '2026-12-07',
    written: ['cs', 'sk', 'en'],
    sources: [
      { title: 'Inland Revenue: Cryptoassets for individuals', url: 'https://www.ird.govt.nz/cryptoassets/individual' },
      { title: 'Inland Revenue: Acquiring, selling and exchanging cryptoassets', url: 'https://www.ird.govt.nz/cryptoassets/individual/buying-selling/acquiring-sell-exchange' },
      { title: 'Inland Revenue: Mining cryptoassets', url: 'https://www.ird.govt.nz/cryptoassets/individual/mining' },
      { title: 'Inland Revenue: Airdrops', url: 'https://www.ird.govt.nz/cryptoassets/individual/airdrops-and-hard-forks/airdrops' },
      { title: 'Inland Revenue: Declare cryptoasset income or loss', url: 'https://www.ird.govt.nz/cryptoassets/taxing/declare-cryptoasset-income-or-loss' },
      { title: 'Inland Revenue: What CARF means for crypto-asset users', url: 'https://www.ird.govt.nz/updates/news-folder/2026/what-carf-means-for-crypto-asset-users' }
    ]
  },
  {
    code: 'HK',
    checked: '2026-12-07',
    written: ['cs', 'sk', 'en'],
    sources: [
      { title: 'IRD: DIPN 39 (Revised), Profits tax treatment of digital assets', url: 'https://www.ird.gov.hk/eng/pdf/dipn39.pdf' },
      { title: 'IRD: Profits tax', url: 'https://www.ird.gov.hk/eng/tax/bus_pft.htm' }
    ]
  },
  {
    code: 'SG',
    checked: '2026-12-07',
    written: ['cs', 'sk', 'en'],
    sources: [
      {
        title: 'IRAS: e-Tax Guide, Income Tax Treatment of Digital Tokens',
        url: 'https://www.iras.gov.sg/docs/default-source/e-tax/etaxguide_cit_income-tax-treatment-of-digital-tokens_091020.pdf?sfvrsn=91dbe1f7_22'
      }
    ]
  },
  {
    code: 'CH',
    checked: '2026-12-07',
    written: ['cs', 'sk', 'en', 'de'],
    sources: [
      { title: 'ESTV: Arbeitspapier Kryptowährungen und Initial Coin/Token Offerings (14.12.2021)', url: 'https://www.estv.admin.ch/dam/de/sd-web/HgzNhzz7q7YD/dbst-arbeitspapier-kryptowaehrungen-de.pdf' },
      { title: 'ESTV: Besteuerung von Kryptowährungen', url: 'https://www.estv.admin.ch/de/kryptowaehrungen-besteuerung' },
      { title: 'ESTV: Kursliste (ICTax)', url: 'https://www.ictax.admin.ch/extern/de.html' }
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

/** The live country pages, CZ and SK first, the rest by name in `locale` (all by name with `homeFirst` false). */
export function liveCryptoCountries(locale: string, homeFirst = true): CryptoCountry[] {
  const codes = sortCountries(
    CRYPTO_COUNTRIES.filter((c) => isCryptoCountryLive(c.code)).map((c) => c.code),
    locale,
    homeFirst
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
