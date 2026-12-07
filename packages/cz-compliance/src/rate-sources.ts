/**
 * Official reference exchange rates published by central banks and tax
 * authorities, behind one interface. Each source says how to ask for the
 * list valid on a day (or the latest one) and how to read the answer; the
 * caller does the fetch, so the backend keeps its own cache and the public
 * pages let Next cache it. ČNB keeps its own module (cnb-rates.ts).
 *
 * Only sources with a free machine-readable feed that needs no API key or
 * account are here. Checked 2026-12-06:
 *  - RBNZ is left out: its only feed is an Excel file behind bot
 *    protection (HTTP 403 to a plain request).
 *  - SNB is left out: the public data portal has monthly averages, not a
 *    daily list, and Swiss VAT uses the ESTV rates anyway (MWSTV Art. 45),
 *    which are here (published by the BAZG).
 *
 * Every list is normalised to "home currency per 1 unit" (`perUnit`), what
 * a converter and the VAT conversion need. `quoted` and `units` keep the
 * number as the source prints it, so a table can show the bank's own
 * figures (MNB quotes 100 JPY, the ECB quotes USD per 1 EUR).
 */
import { COUNTRY_PACKS } from './countries/index.js';
import type { CountryCode, CurrencyCode, VatExchangeRate } from './countries/types.js';

export type RateSourceId =
  | 'ecb'
  | 'nbp'
  | 'mnb'
  | 'bnr'
  | 'riksbank'
  | 'nationalbanken'
  | 'norges-bank'
  | 'hmrc'
  | 'rba'
  | 'bank-of-canada'
  | 'us-treasury'
  | 'estv';

export interface RateRow {
  /** ISO 4217 code; the US Treasury list has none, there it is the published "Country-Currency" label. */
  code: string;
  /** Home currency per 1 unit of `code`. */
  perUnit: number;
  /** The figure as published. */
  quoted: number;
  /** For `per_unit` sources: how many units `quoted` is for (100 JPY); 1 otherwise. */
  units: number;
}

export interface RateList {
  /** Day of the list (YYYY-MM-DD); for monthly and quarterly lists the day they apply from. */
  date: string;
  rows: RateRow[];
}

export interface RateRequest {
  url: string;
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
}

export interface RateSourceSpec {
  id: RateSourceId;
  /** Official name of the publisher, in English. */
  publisher: string;
  /** Short name used in titles (ECB, NBP, HMRC). */
  short: string;
  /** Home currency of the list. */
  base: CurrencyCode;
  /** Countries whose businesses use this list as their reference; 'EU' for the euro area. */
  countries: readonly CountryCode[];
  frequency: 'daily' | 'monthly' | 'quarterly';
  /** How the source prints a rate: home currency per unit(s) of the other one, or units of the other one per 1 home unit. */
  quote: 'per_unit' | 'per_base';
  /** First day a past list can be asked for; null = only the latest list is published as data. */
  earliest: string | null;
  /** Human-readable page of the publisher, cited on the public page. */
  page: string;
  /** Machine-readable endpoint, for the record. */
  feed: string;
  /** ISO date the feed and its format were last checked. */
  checked: string;
  /**
   * The list a document converts at when no pack's VAT law names one
   * (`homeRateSource`); default `on_or_before`. A list that only applies
   * from the day after it is published says `before`.
   */
  homeList?: 'before' | 'on_or_before';
  /** Request for the list valid on `day` (YYYY-MM-DD), or the latest list when null. */
  request(day: string | null): RateRequest;
  /** The list valid on `day` (the last one published on or before it), or the latest when null. */
  parse(body: string, day: string | null): RateList | null;
}

/** `iso` shifted by `days` calendar days (UTC arithmetic, so no DST surprises). */
export function addIsoDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Past lists are asked for over a window, so weekends and holidays still find the last published day. */
const LOOKBACK_DAYS = 10;

const num = (s: string | undefined): number => Number((s ?? '').trim().replace(',', '.'));
const valid = (n: number) => Number.isFinite(n) && n > 0;
const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const attr = (tag: string, name: string): string | undefined => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1];

/** Rows of the latest day on or before `upTo` from (day, code, perUnit, quoted, units) observations. */
function lastDay(obs: { day: string; row: RateRow }[], upTo: string | null): RateList | null {
  const usable = obs.filter((o) => !upTo || o.day <= upTo);
  if (usable.length === 0) return null;
  const date = usable.reduce((max, o) => (o.day > max ? o.day : max), usable[0]!.day);
  const rows = new Map<string, RateRow>();
  for (const o of usable) if (o.day === date) rows.set(o.row.code, o.row);
  return rows.size ? { date, rows: [...rows.values()].sort((a, b) => a.code.localeCompare(b.code)) } : null;
}

/** A per-base quote (units per 1 home unit) as a row. */
const perBase = (code: string, quoted: number): RateRow => ({ code, perUnit: 1 / quoted, quoted, units: 1 });
/** A per-unit quote (home per `units` units) as a row. */
const perUnit = (code: string, quoted: number, units: number): RateRow => ({ code, perUnit: quoted / units, quoted, units });

/** Semicolon or comma separated CSV with a header row; quotes stripped. */
function csvRows(text: string, sep: string): Record<string, string>[] {
  const lines = text.trim().split(/\r?\n/);
  const head = (lines.shift() ?? '').split(sep).map((h) => h.replace(/"/g, '').trim());
  return lines.map((line) => {
    const cols = line.split(sep).map((c) => c.replace(/"/g, '').trim());
    return Object.fromEntries(head.map((h, i) => [h, cols[i] ?? '']));
  });
}

/** ECB euro reference rates: units per 1 EUR, every TARGET working day around 16:00 CET. */
const ECB: RateSourceSpec = {
  id: 'ecb',
  publisher: 'European Central Bank',
  short: 'ECB',
  base: 'EUR',
  countries: ['EU'],
  frequency: 'daily',
  quote: 'per_base',
  earliest: '1999-01-04',
  page: 'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html',
  feed: 'https://data-api.ecb.europa.eu/service/data/EXR/D..EUR.SP00.A',
  checked: '2026-12-06',
  request(day) {
    const end = day ?? new Date().toISOString().slice(0, 10);
    return { url: `${this.feed}?startPeriod=${addIsoDays(end, -LOOKBACK_DAYS)}&endPeriod=${end}&format=csvdata` };
  },
  parse(body, day) {
    const obs = csvRows(body, ',')
      .map((r) => ({ day: r.TIME_PERIOD ?? '', code: r.CURRENCY ?? '', v: num(r.OBS_VALUE) }))
      .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.day) && /^[A-Z]{3}$/.test(r.code) && valid(r.v))
      .map((r) => ({ day: r.day, row: perBase(r.code, r.v) }));
    return lastDay(obs, day);
  },
};

/** NBP table A: PLN per 1 unit (mid rates), every Polish working day around 12:00. */
const NBP: RateSourceSpec = {
  id: 'nbp',
  publisher: 'Narodowy Bank Polski',
  short: 'NBP',
  base: 'PLN',
  countries: ['PL'],
  frequency: 'daily',
  quote: 'per_unit',
  earliest: '2002-01-02',
  page: 'https://nbp.pl/statystyka-i-sprawozdawczosc/kursy/tabela-a/',
  feed: 'https://api.nbp.pl/api/exchangerates/tables/A/',
  checked: '2026-12-06',
  request(day) {
    // A single day answers 404 on weekends, so a past day asks for a window.
    return { url: day ? `${this.feed}${addIsoDays(day, -LOOKBACK_DAYS)}/${day}/?format=json` : `${this.feed}?format=json` };
  },
  parse(body, day) {
    let tables: { effectiveDate?: string; rates?: { code?: string; mid?: number }[] }[];
    try {
      tables = JSON.parse(body);
    } catch {
      return null;
    }
    if (!Array.isArray(tables)) return null;
    const obs = tables.flatMap((t) =>
      (t.rates ?? [])
        .filter((r) => typeof r.code === 'string' && /^[A-Z]{3}$/.test(r.code) && valid(Number(r.mid)))
        .map((r) => ({ day: t.effectiveDate ?? '', row: perUnit(r.code!, Number(r.mid), 1) }))
    );
    return lastDay(obs, day);
  },
};

/**
 * MNB official rates over the bank's SOAP service. It answers only over
 * plain http (the https address returns 404, checked 2026-12-06); the data
 * is public and read-only. A past day must name the currencies, so this is
 * the list MNB publishes daily.
 */
export const MNB_CURRENCIES = 'AUD,BRL,CAD,CHF,CNY,CZK,DKK,EUR,GBP,HKD,IDR,ILS,INR,ISK,JPY,KRW,MXN,MYR,NOK,NZD,PHP,PLN,RON,RSD,RUB,SEK,SGD,THB,TRY,UAH,USD,ZAR';
const soap = (inner: string) =>
  `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:web="http://www.mnb.hu/webservices/"><soap:Body>${inner}</soap:Body></soap:Envelope>`;
const MNB: RateSourceSpec = {
  id: 'mnb',
  publisher: 'Magyar Nemzeti Bank',
  short: 'MNB',
  base: 'HUF',
  countries: ['HU'],
  frequency: 'daily',
  quote: 'per_unit',
  earliest: '2000-01-03',
  page: 'https://www.mnb.hu/arfolyamok',
  feed: 'http://www.mnb.hu/arfolyamok.asmx',
  checked: '2026-12-06',
  request(day) {
    const action = day ? 'GetExchangeRates' : 'GetCurrentExchangeRates';
    const inner = day
      ? `<web:GetExchangeRates><web:startDate>${addIsoDays(day, -LOOKBACK_DAYS)}</web:startDate><web:endDate>${day}</web:endDate><web:currencyNames>${MNB_CURRENCIES}</web:currencyNames></web:GetExchangeRates>`
      : '<web:GetCurrentExchangeRates/>';
    return {
      url: this.feed,
      method: 'POST',
      headers: { 'content-type': 'text/xml; charset=utf-8', SOAPAction: `"http://www.mnb.hu/webservices/MNBArfolyamServiceSoap/${action}"` },
      body: soap(inner),
    };
  },
  parse(body, day) {
    const xml = decode(body);
    const obs: { day: string; row: RateRow }[] = [];
    for (const d of xml.matchAll(/<Day date="(\d{4}-\d{2}-\d{2})">([\s\S]*?)<\/Day>/g)) {
      for (const r of d[2]!.matchAll(/<Rate([^>]*)>([^<]+)<\/Rate>/g)) {
        const code = attr(r[1]!, 'curr') ?? '';
        const units = num(attr(r[1]!, 'unit') ?? '1');
        const v = num(r[2]);
        if (/^[A-Z]{3}$/.test(code) && valid(units) && valid(v)) obs.push({ day: d[1]!, row: perUnit(code, v, units) });
      }
    }
    return lastDay(obs, day);
  },
};

/**
 * BNR reference rates: RON per unit (some per 100), published around 13:00
 * for the next banking day. The site moved its XML to curs.bnr.ro in 2026;
 * a past day comes from the year file.
 */
const BNR: RateSourceSpec = {
  id: 'bnr',
  publisher: 'Banca Națională a României',
  short: 'BNR',
  base: 'RON',
  countries: ['RO'],
  frequency: 'daily',
  quote: 'per_unit',
  earliest: '2005-01-03',
  page: 'https://www.bnr.ro/Cursul-de-schimb--7372.aspx',
  feed: 'https://curs.bnr.ro/nbrfxrates.xml',
  checked: '2026-12-06',
  request(day) {
    // In the first days of January the year file may hold nothing before the day yet; the caller retries the year before (bnrPreviousYear).
    return { url: day ? `https://curs.bnr.ro/files/xml/years/nbrfxrates${day.slice(0, 4)}.xml` : this.feed };
  },
  parse(body, day) {
    const obs: { day: string; row: RateRow }[] = [];
    for (const c of body.matchAll(/<Cube date="(\d{4}-\d{2}-\d{2})">([\s\S]*?)<\/Cube>/g)) {
      for (const r of c[2]!.matchAll(/<Rate([^>]*)>([^<]+)<\/Rate>/g)) {
        const code = attr(r[1]!, 'currency') ?? '';
        const units = num(attr(r[1]!, 'multiplier') ?? '1');
        const v = num(r[2]);
        if (/^[A-Z]{3}$/.test(code) && valid(units) && valid(v)) obs.push({ day: c[1]!, row: perUnit(code, v, units) });
      }
    }
    return lastDay(obs, day);
  },
};

/** For a BNR day in early January: the request for the year before, when the day's own year file had no list yet. */
export function bnrPreviousYear(day: string): RateRequest {
  return { url: `https://curs.bnr.ro/files/xml/years/nbrfxrates${Number(day.slice(0, 4)) - 1}.xml` };
}

/** Riksbank daily mid rates (series group 130): SEK per 1 unit. The keyless API allows a few calls a minute, so callers must cache. */
const RIKSBANK: RateSourceSpec = {
  id: 'riksbank',
  publisher: 'Sveriges Riksbank',
  short: 'Riksbank',
  base: 'SEK',
  countries: ['SE'],
  frequency: 'daily',
  quote: 'per_unit',
  earliest: '1993-01-04',
  page: 'https://www.riksbank.se/en-gb/statistics/interest-rates-and-exchange-rates/',
  feed: 'https://api.riksbank.se/swea/v1/Observations',
  checked: '2026-12-06',
  request(day) {
    return { url: day ? `${this.feed}/ByGroup/130/${addIsoDays(day, -LOOKBACK_DAYS)}/${day}` : `${this.feed}/Latest/ByGroup/130` };
  },
  parse(body, day) {
    let rows: { seriesId?: string; date?: string; value?: number }[];
    try {
      rows = JSON.parse(body);
    } catch {
      return null;
    }
    if (!Array.isArray(rows)) return null;
    // SEKUSDPMI → USD; SEKETT is the krona itself. Closed series (ATS, DEM…) carry old dates and fall out with lastDay.
    const obs = rows
      .map((r) => ({ code: /^SEK([A-Z]{3})PMI$/.exec(r.seriesId ?? '')?.[1], day: r.date ?? '', v: Number(r.value) }))
      .filter((r): r is { code: string; day: string; v: number } => !!r.code && valid(r.v))
      .map((r) => ({ day: r.day, row: perUnit(r.code, r.v, 1) }));
    return lastDay(obs, day);
  },
};

/** Danmarks Nationalbank: DKK per 100 units. Only the latest list is published as a feed. */
const NATIONALBANKEN: RateSourceSpec = {
  id: 'nationalbanken',
  publisher: 'Danmarks Nationalbank',
  short: 'Nationalbanken',
  base: 'DKK',
  countries: ['DK'],
  frequency: 'daily',
  quote: 'per_unit',
  earliest: null,
  page: 'https://www.nationalbanken.dk/en/what-we-do/stable-prices-monetary-policy-and-the-danish-economy/exchange-rates',
  feed: 'https://www.nationalbanken.dk/api/currencyratesxml?lang=en',
  checked: '2026-12-06',
  request() {
    return { url: this.feed };
  },
  parse(body) {
    const date = /<dailyrates id="(\d{4}-\d{2}-\d{2})"/.exec(body)?.[1];
    if (!date) return null;
    const obs: { day: string; row: RateRow }[] = [];
    for (const c of body.matchAll(/<currency([^>]*)\/>/g)) {
      const code = attr(c[1]!, 'code') ?? '';
      const v = num(attr(c[1]!, 'rate'));
      if (/^[A-Z]{3}$/.test(code) && valid(v)) obs.push({ day: date, row: perUnit(code, v, 100) });
    }
    return lastDay(obs, null);
  },
};

/** Norges Bank: NOK per 1 or 100 units (the UNIT_MULT column), every Norwegian banking day. */
const NORGES_BANK: RateSourceSpec = {
  id: 'norges-bank',
  publisher: 'Norges Bank',
  short: 'Norges Bank',
  base: 'NOK',
  countries: ['NO'],
  frequency: 'daily',
  quote: 'per_unit',
  earliest: '1999-01-04',
  page: 'https://www.norges-bank.no/en/topics/Statistics/exchange_rates/',
  feed: 'https://data.norges-bank.no/api/data/EXR/B..NOK.SP',
  checked: '2026-12-06',
  request(day) {
    return {
      url: day
        ? `${this.feed}?format=csv&startPeriod=${addIsoDays(day, -LOOKBACK_DAYS)}&endPeriod=${day}&locale=en`
        : `${this.feed}?format=csv&lastNObservations=1&locale=en`,
    };
  },
  parse(body, day) {
    const obs = csvRows(body, ';')
      .map((r) => ({ code: r.BASE_CUR ?? '', day: r.TIME_PERIOD ?? '', v: num(r.OBS_VALUE), mult: Number(r.UNIT_MULT ?? '0') }))
      .filter((r) => /^[A-Z]{3}$/.test(r.code) && /^\d{4}-\d{2}-\d{2}$/.test(r.day) && valid(r.v) && Number.isInteger(r.mult))
      .map((r) => ({ day: r.day, row: perUnit(r.code, r.v, 10 ** r.mult) }));
    // The latest observation differs per currency (RUB stopped in 2022): keep only the newest day's list.
    return lastDay(obs, day);
  },
};

/** HMRC monthly exchange rates: units per 1 GBP for the calendar month, published on the trade tariff service. */
const HMRC: RateSourceSpec = {
  id: 'hmrc',
  publisher: 'HM Revenue & Customs',
  short: 'HMRC',
  base: 'GBP',
  countries: ['GB'],
  frequency: 'monthly',
  quote: 'per_base',
  earliest: '2021-01-01',
  page: 'https://www.trade-tariff.service.gov.uk/exchange_rates',
  feed: 'https://www.trade-tariff.service.gov.uk/api/v2/exchange_rates/files/',
  checked: '2026-12-06',
  request(day) {
    const month = (day ?? new Date().toISOString().slice(0, 10)).slice(0, 7);
    return { url: `${this.feed}monthly_xml_${month}.xml` };
  },
  parse(body) {
    const period = /Period="(\d{2})\/(\w{3})\/(\d{4})/.exec(body);
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const m = period ? months.indexOf(period[2]!) : -1;
    if (!period || m < 0) return null;
    const date = `${period[3]}-${String(m + 1).padStart(2, '0')}-${period[1]}`;
    const rows = new Map<string, RateRow>();
    for (const e of body.matchAll(/<exchangeRate>([\s\S]*?)<\/exchangeRate>/g)) {
      const code = /<currencyCode>([A-Z]{3})<\/currencyCode>/.exec(e[1]!)?.[1];
      const v = num(/<rateNew>([^<]+)<\/rateNew>/.exec(e[1]!)?.[1]);
      // Several countries share a currency (EUR); the rate is the same, keep one row.
      if (code && valid(v) && !rows.has(code)) rows.set(code, perBase(code, v));
    }
    return rows.size ? { date, rows: [...rows.values()].sort((a, b) => a.code.localeCompare(b.code)) } : null;
  },
};

/** RBA 4 pm rates: units per 1 AUD. The RSS feed carries the latest day only. */
const RBA: RateSourceSpec = {
  id: 'rba',
  publisher: 'Reserve Bank of Australia',
  short: 'RBA',
  base: 'AUD',
  countries: ['AU'],
  frequency: 'daily',
  quote: 'per_base',
  earliest: null,
  page: 'https://www.rba.gov.au/statistics/frequency/exchange-rates.html',
  feed: 'https://www.rba.gov.au/rss/rss-cb-exchange-rates.xml',
  checked: '2026-12-06',
  request() {
    return { url: this.feed };
  },
  parse(body) {
    const obs: { day: string; row: RateRow }[] = [];
    for (const item of body.matchAll(/<item\b[\s\S]*?<\/item>/g)) {
      const x = item[0];
      const code = /<cb:targetCurrency>([A-Z]{3})<\/cb:targetCurrency>/.exec(x)?.[1];
      const base = /<cb:baseCurrency>([A-Z]{3})<\/cb:baseCurrency>/.exec(x)?.[1];
      const day = /<cb:period>(\d{4}-\d{2}-\d{2})<\/cb:period>/.exec(x)?.[1];
      const v = num(/<cb:value>([^<]+)<\/cb:value>/.exec(x)?.[1]);
      if (code && base === 'AUD' && day && valid(v)) obs.push({ day, row: perBase(code, v) });
    }
    return lastDay(obs, null);
  },
};

/** Bank of Canada daily averages: CAD per 1 unit, published each business day by 16:30 ET. */
const BANK_OF_CANADA: RateSourceSpec = {
  id: 'bank-of-canada',
  publisher: 'Bank of Canada',
  short: 'Bank of Canada',
  base: 'CAD',
  countries: ['CA'],
  frequency: 'daily',
  quote: 'per_unit',
  earliest: '2017-01-03',
  page: 'https://www.bankofcanada.ca/rates/exchange/daily-exchange-rates/',
  feed: 'https://www.bankofcanada.ca/valet/observations/group/FX_RATES_DAILY/json',
  checked: '2026-12-06',
  request(day) {
    return { url: day ? `${this.feed}?start_date=${addIsoDays(day, -LOOKBACK_DAYS)}&end_date=${day}` : `${this.feed}?recent=1` };
  },
  parse(body, day) {
    let data: { observations?: Record<string, unknown>[] };
    try {
      data = JSON.parse(body);
    } catch {
      return null;
    }
    const obs: { day: string; row: RateRow }[] = [];
    for (const o of data.observations ?? []) {
      const d = typeof o.d === 'string' ? o.d : '';
      for (const [key, value] of Object.entries(o)) {
        const code = /^FX([A-Z]{3})CAD$/.exec(key)?.[1];
        const v = num((value as { v?: string } | null)?.v);
        if (code && valid(v)) obs.push({ day: d, row: perUnit(code, v, 1) });
      }
    }
    return lastDay(obs, day);
  },
};

/**
 * US Treasury reporting rates of exchange: units per 1 USD, set quarterly
 * for federal agencies' reporting. The list has no ISO codes, so rows carry
 * the published "Country-Currency" label.
 */
const US_TREASURY: RateSourceSpec = {
  id: 'us-treasury',
  publisher: 'U.S. Department of the Treasury, Bureau of the Fiscal Service',
  short: 'U.S. Treasury',
  base: 'USD',
  countries: ['US'],
  frequency: 'quarterly',
  quote: 'per_base',
  earliest: '2001-03-31',
  page: 'https://fiscaldata.treasury.gov/datasets/treasury-reporting-rates-exchange/treasury-reporting-rates-of-exchange',
  feed: 'https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/od/rates_of_exchange',
  checked: '2026-12-06',
  request(day) {
    // Two quarters of rows at most (about 170 each), newest first; parse keeps the newest quarter on or before the day.
    const filter = day ? `&filter=record_date:lte:${day}` : '';
    return { url: `${this.feed}?fields=country_currency_desc,exchange_rate,record_date&sort=-record_date&page%5Bsize%5D=400${filter}` };
  },
  parse(body, day) {
    let data: { data?: { country_currency_desc?: string; exchange_rate?: string; record_date?: string }[] };
    try {
      data = JSON.parse(body);
    } catch {
      return null;
    }
    const obs = (data.data ?? [])
      .map((r) => ({ code: (r.country_currency_desc ?? '').trim(), day: r.record_date ?? '', v: num(r.exchange_rate) }))
      .filter((r) => r.code && /^\d{4}-\d{2}-\d{2}$/.test(r.day) && valid(r.v))
      .map((r) => ({ day: r.day, row: perBase(r.code, r.v) }));
    return lastDay(obs, day);
  },
};

/**
 * ESTV daily rates (Swiss VAT, MWSTV Art. 45), published by the BAZG as
 * CHF per 1 or 100 units around 07:00. A list applies from the next day
 * (its `gueltigkeit`: Friday's list covers the weekend and Monday), so a
 * document takes the last list published before its tax point. Asked for
 * a weekend or holiday, the feed answers with the last published list.
 */
const ESTV: RateSourceSpec = {
  id: 'estv',
  publisher: 'Swiss Federal Tax Administration (ESTV), published by the BAZG',
  short: 'ESTV',
  base: 'CHF',
  countries: ['CH', 'LI'],
  frequency: 'daily',
  quote: 'per_unit',
  earliest: '2023-01-03',
  page: 'https://www.estv.admin.ch/de/mwst-fremdwaehrungskurse',
  feed: 'https://www.backend-rates.bazg.admin.ch/api/xmldaily',
  checked: '2026-12-07',
  homeList: 'before',
  request(day) {
    return { url: day ? `${this.feed}?d=${day.replace(/-/g, '')}&locale=en` : `${this.feed}?locale=en` };
  },
  parse(body, day) {
    const d = /<datum>(\d{2})\.(\d{2})\.(\d{4})<\/datum>/.exec(body);
    if (!d) return null;
    const date = `${d[3]}-${d[2]}-${d[1]}`;
    const obs: { day: string; row: RateRow }[] = [];
    for (const e of body.matchAll(/<devise[^>]*>([\s\S]*?)<\/devise>/g)) {
      const unit = /<waehrung>\s*(\d+)\s+([A-Z]{3})\s*<\/waehrung>/.exec(e[1]!);
      const v = num(/<kurs>([^<]+)<\/kurs>/.exec(e[1]!)?.[1]);
      if (unit && valid(v)) obs.push({ day: date, row: perUnit(unit[2]!, v, Number(unit[1])) });
    }
    return lastDay(obs, day);
  },
};

export const RATE_SOURCES: readonly RateSourceSpec[] = [ECB, NBP, MNB, BNR, RIKSBANK, NATIONALBANKEN, NORGES_BANK, HMRC, RBA, BANK_OF_CANADA, US_TREASURY, ESTV];

export function rateSource(id: string | null | undefined): RateSourceSpec | undefined {
  return RATE_SOURCES.find((s) => s.id === id);
}

/**
 * Fetches and parses the list valid on `day` (latest when null). `fetchImpl`
 * lets the caller add caching (Next's `next.revalidate`, an in-memory map).
 * Never throws: a network error or an unreadable answer is null.
 */
export async function fetchRateList(
  source: RateSourceSpec,
  day: string | null,
  fetchImpl: (url: string, init: RequestInit) => Promise<Response> = (url, init) => fetch(url, init),
  timeoutMs = 8000
): Promise<RateList | null> {
  const load = async (req: RateRequest) => {
    const res = await fetchImpl(req.url, {
      method: req.method ?? 'GET',
      headers: req.headers,
      body: req.body,
      signal: AbortSignal.timeout(timeoutMs),
    });
    return res.ok ? source.parse(await res.text(), day) : null;
  };
  try {
    const list = await load(source.request(day));
    if (list || !day || source.id !== 'bnr') return list;
    return await load(bnrPreviousYear(day));
  } catch {
    return null;
  }
}

/**
 * The list a document with tax point `taxPoint` converts at, as a day to
 * pass to `fetchRateList`:
 *  - `before`: the last list published before the tax point (PL art. 31a:
 *    the last working day before; RO Norme pt. 35: the rate BNR published
 *    the banking day before), so the day before the tax point;
 *  - `on_or_before`: the list valid on the tax point itself.
 */
export function rateListDay(taxPoint: string, list: 'before' | 'on_or_before'): string {
  return list === 'before' ? addIsoDays(taxPoint, -1) : taxPoint;
}

/**
 * The official list a company with this home currency converts its
 * documents at for VAT, from the packs' `vatExchangeRate` capability. The
 * callers know the home currency, not the pack, so every pack keeping its
 * books in that currency must define the same rule; otherwise (or with
 * none) null, and the caller keeps its fallback (ECB). CZK and EUR are not
 * packs here: ČNB and the ECB stay with the backend's own code.
 */
export function vatRateSourceForHome(home: string): { spec: RateSourceSpec; rule: VatExchangeRate } | null {
  const code = home.toUpperCase();
  const rules = Object.values(COUNTRY_PACKS)
    .filter((p) => p.currency === code)
    .map((p) => p.vatExchangeRate);
  const first = rules[0];
  if (!first || rules.some((r) => !r || r.source !== first.source || r.list !== first.list)) return null;
  const spec = rateSource(first.source);
  return spec && spec.base === code ? { spec, rule: first } : null;
}

/**
 * The US Treasury list has no ISO codes; its "Country-Currency" label per
 * code, for the currencies a document can be in (list of 2026-09-30,
 * checked 2026-12-07). A code missing here is not looked up there.
 */
export const US_TREASURY_LABELS: Readonly<Record<string, string>> = {
  AED: 'United Arab Emirates-Dirham',
  AUD: 'Australia-Dollar',
  BHD: 'Bahrain-Dinar',
  BRL: 'Brazil-Real',
  CAD: 'Canada-Dollar',
  CHF: 'Switzerland-Franc',
  CNY: 'China-Renminbi',
  CZK: 'Czech Republic-Koruna',
  DKK: 'Denmark-Krone',
  EUR: 'Euro Zone-Euro',
  GBP: 'United Kingdom-Pound',
  HKD: 'Hong Kong-Dollar',
  HUF: 'Hungary-Forint',
  ILS: 'Israel-Shekel',
  INR: 'India-Rupee',
  ISK: 'Iceland-Krona',
  JPY: 'Japan-Yen',
  KRW: 'Korea-Won',
  MXN: 'Mexico-Peso',
  NOK: 'Norway-Krone',
  NZD: 'New Zealand-Dollar',
  OMR: 'Oman-Rial',
  PLN: 'Poland-Zloty',
  QAR: 'Qatar-Riyal',
  RON: 'Romania-New Leu',
  SAR: 'Saudi Arabia-Riyal',
  SEK: 'Sweden-Krona',
  SGD: 'Singapore-Dollar',
  THB: 'Thailand-Baht',
  TRY: 'Turkey-New Lira',
  UAH: 'Ukraine-Hryvnia',
  ZAR: 'South Africa-Rand',
};

/** The row for ISO `code` in a list of `source` (the US Treasury list is keyed by its labels). */
export function rateRowFor(source: RateSourceSpec, list: RateList, code: string): RateRow | undefined {
  const upper = code.toUpperCase();
  const key = source.id === 'us-treasury' ? US_TREASURY_LABELS[upper] : upper;
  return key ? list.rows.find((r) => r.code === key) : undefined;
}

export interface HomeRateSource {
  spec: RateSourceSpec;
  list: 'before' | 'on_or_before';
  /** True when a pack's VAT law names this list (`vatRateSourceForHome`). */
  statutory: boolean;
}

/**
 * The official list a company with this home currency converts its
 * documents at: the statutory one of its pack when there is one, else the
 * list its own central bank or tax authority publishes in that currency
 * (HMRC for GBP, Riksbank for SEK, ESTV for CHF), valid on the tax point
 * (or the one before it, see `homeList`). Null for CZK
 * and EUR (ČNB and the ECB stay with the backend's own code) and for a
 * currency without a source here (NZD, SGD, HKD…): the caller falls back
 * to an ECB cross rate.
 */
export function homeRateSource(home: string): HomeRateSource | null {
  const code = home.toUpperCase();
  if (code === 'CZK' || code === 'EUR') return null;
  const vat = vatRateSourceForHome(code);
  if (vat) return { spec: vat.spec, list: vat.rule.list, statutory: true };
  const spec = RATE_SOURCES.find((s) => s.base === code);
  return spec ? { spec, list: spec.homeList ?? 'on_or_before', statutory: false } : null;
}
