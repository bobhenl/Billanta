import {
  countryPack,
  defaultNumberPattern,
  homeCurrencyForCountry,
  packFormatLocale,
  renderDocumentNumber,
  sampleNames,
  samplePrice
} from '@faktur/cz-compliance';
import { intlLocale } from '@/i18n/locales';
import { bankVariant, countriesAnswer, qrVariant, vatVariant, type BankVariant, type QrVariant, type VatVariant } from './marketing-copy';
import { countryName, sortCountries } from './tool-countries';
import { formatPlanPrice } from './plans';
import { fromPrice } from './pricing-country';
import { marketingFromPrice, pricingCaps, pricingCountries } from './pricing-caps';

/** What the homepage shows for one country, small enough to pass to the browser for every open country. */
export type MarketingCountryFacts = {
  qr: QrVariant | null;
  bank: BankVariant;
  vat: VatVariant;
  /** "What you keep" is worked out with the Czech sole-trader rules only (CZK home currency). */
  netIncome: boolean;
  /** The hero's sample invoice: an invented customer, an amount in the country's currency and number format. */
  customer: string;
  amount: string;
  number: string;
  /** The FAQ's "paid plans from" price. */
  fromPrice: string;
};

// About 580 euros, the Czech example's 14 520 Kč.
const SAMPLE_EUROS = 580;
// The fourth invoice of the year, in the default `{YYYY}-{NNNN}` pattern every company starts with.
const SAMPLE_SEQUENCE = 4;

function sample(code: string): { customer: string; amount: string } {
  if (code === 'CZ') return { customer: 'Dvořák & Partners s.r.o.', amount: whole(14520, 'CZK', 'cs-CZ') };
  if (code === 'SK') return { customer: 'Kováč & Partneri s.r.o.', amount: whole(SAMPLE_EUROS, 'EUR', 'sk-SK') };
  const pack = countryPack(code);
  const currency = pack?.currency ?? 'EUR';
  return {
    customer: sampleNames(code).customers[0]?.name ?? '',
    amount: whole(samplePrice(SAMPLE_EUROS, currency), currency, pack ? packFormatLocale(pack) : 'en')
  };
}

const whole = (value: number, currency: string, formatLocale: string) =>
  new Intl.NumberFormat(formatLocale, { style: 'currency', currency, maximumFractionDigits: 0 }).format(value);

/**
 * Server-only (reads the open countries and price tiers at run time, like
 * /pricing). The facts per offered country, and the one the page renders
 * with: the locale's default, which is what crawlers and visitors without a
 * pick see, and what the structured data describes.
 */
export function marketingCountryFacts(locale: string): {
  countries: string[];
  defaultCountry: string;
  facts: Record<string, MarketingCountryFacts>;
} {
  const { countries, defaultCountry } = pricingCountries(locale);
  const year = new Date().getFullYear();
  const number = renderDocumentNumber(defaultNumberPattern('invoice'), { year, month: 1, sequence: SAMPLE_SEQUENCE });
  const facts: Record<string, MarketingCountryFacts> = {};
  for (const code of countries) {
    const caps = pricingCaps(code);
    const price = fromPrice(caps);
    facts[code] = {
      qr: qrVariant(code, countryPack(code)?.payments.qr),
      bank: bankVariant(code),
      vat: vatVariant(code, caps.returnForm),
      netIncome: homeCurrencyForCountry(code) === 'CZK',
      ...sample(code),
      number,
      // The default country quotes the same price as the FAQPage markup (marketingFromPrice), so
      // the server-rendered answer and its structured data agree.
      fromPrice: code === defaultCountry ? marketingFromPrice(locale) : formatPlanPrice(price.value, price.currency, locale)
    };
  }
  return { countries, defaultCountry, facts };
}

/** `marketing.faq.items.countries`: the question and the sentences its answer is put together from. */
export type CountriesAnswerText = { q: string; aNone: string; aOpen: string; aXrechnung: string; aReturns: string; aOnly: string };

/**
 * Server-only. The homepage's "outside Czechia and Slovakia?" answer for the
 * countries open at run time, the one text the accordion, the FAQPage markup,
 * llms.txt and the site search all quote. The list used to be typed into the
 * messages and named twenty countries whether EXTRA_COUNTRIES opened them or not.
 */
export function homeCountriesAnswer(locale: string, text: CountriesAnswerText): string {
  const packs = pricingCountries(locale).countries.filter((c) => c !== 'CZ' && c !== 'SK');
  const answer = countriesAnswer(
    packs.map((code) => {
      const caps = pricingCaps(code);
      return { code, xrechnung: caps.xrechnung, returnForm: caps.returnForm };
    })
  );
  if (answer.kind === 'none') return text.aNone;
  const intl = intlLocale(locale);
  const list = (codes: string[]) =>
    new Intl.ListFormat(intl, { type: 'conjunction' }).format(sortCountries(codes, intl).map((c) => countryName(c, intl)));
  return [
    text.aOpen.replace('{countries}', list(answer.countries)),
    answer.xrechnung ? text.aXrechnung : null,
    answer.returns.length ? text.aReturns.replace('{countries}', list(answer.returns)) : null,
    text.aOnly
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * The homepage FAQ as plain question / answer pairs (llms.txt, the site
 * search), with the countries answer put together and `{price}` filled like
 * the page does: the site search shows the answer as it is.
 */
export function homeFaqTexts(locale: string, items: Record<string, { q: string; a?: string }>): { q: string; a: string }[] {
  const price = marketingFromPrice(locale);
  return Object.entries(items).map(([key, item]) => ({
    q: item.q,
    a: key === 'countries' ? homeCountriesAnswer(locale, item as CountriesAnswerText) : (item.a ?? '').replace(/\{price\}/g, price)
  }));
}
