import { describe, expect, it, vi } from 'vitest';
import {
  addIsoDays,
  fetchRateList,
  homeRateSource,
  RATE_SOURCES,
  rateListDay,
  rateRowFor,
  rateSource,
  vatRateSourceForHome,
  type RateList,
} from '../rate-sources.js';

const src = (id: string) => {
  const s = rateSource(id);
  if (!s) throw new Error(id);
  return s;
};
const row = (list: RateList | null, code: string) => list?.rows.find((r) => r.code === code);

describe('addIsoDays / rateListDay', () => {
  it('crosses month, year and leap-day boundaries', () => {
    expect(addIsoDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addIsoDays('2028-03-01', -1)).toBe('2028-02-29');
    expect(addIsoDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(addIsoDays('2026-10-25', 1)).toBe('2026-10-26');
  });
  it('asks for the day before the tax point for "before" lists', () => {
    expect(rateListDay('2026-12-07', 'before')).toBe('2026-12-06');
    expect(rateListDay('2026-12-07', 'on_or_before')).toBe('2026-12-07');
  });
});

describe('registry', () => {
  it('has unique ids, a checked date and an https page for every source', () => {
    expect(new Set(RATE_SOURCES.map((s) => s.id)).size).toBe(RATE_SOURCES.length);
    for (const s of RATE_SOURCES) {
      expect(s.checked).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(s.page).toMatch(/^https:\/\//);
    }
  });
});

describe('parsers', () => {
  it('ECB: units per EUR, last day on or before the asked one', () => {
    const csv = [
      'KEY,FREQ,CURRENCY,CURRENCY_DENOM,EXR_TYPE,EXR_SUFFIX,TIME_PERIOD,OBS_VALUE',
      'EXR.D.USD.EUR.SP00.A,D,USD,EUR,SP00,A,2026-12-03,1.0800',
      'EXR.D.USD.EUR.SP00.A,D,USD,EUR,SP00,A,2026-12-04,1.0801',
      'EXR.D.JPY.EUR.SP00.A,D,JPY,EUR,SP00,A,2026-12-04,173.95',
    ].join('\n');
    const l = src('ecb').parse(csv, '2026-12-06');
    expect(l?.date).toBe('2026-12-04');
    expect(row(l, 'USD')).toMatchObject({ quoted: 1.0801, units: 1 });
    expect(row(l, 'USD')!.perUnit).toBeCloseTo(1 / 1.0801, 10);
    expect(src('ecb').parse(csv, '2026-12-03')?.rows.map((r) => r.code)).toEqual(['USD']);
  });

  it('NBP: table A mid rates, never a day after the asked one', () => {
    const json = JSON.stringify([
      { table: 'A', effectiveDate: '2026-12-03', rates: [{ code: 'EUR', mid: 4.45 }] },
      { table: 'A', effectiveDate: '2026-12-04', rates: [{ code: 'EUR', mid: 4.449 }, { code: 'USD', mid: 4.1175 }] },
    ]);
    expect(row(src('nbp').parse(json, '2026-12-03'), 'EUR')?.perUnit).toBe(4.45);
    const l = src('nbp').parse(json, null);
    expect(l?.date).toBe('2026-12-04');
    expect(row(l, 'USD')?.perUnit).toBe(4.1175);
    expect(src('nbp').parse('<html>', null)).toBeNull();
  });

  it('MNB: escaped SOAP payload, comma decimals and the unit attribute', () => {
    const inner = '<MNBExchangeRates><Day date="2026-12-04"><Rate unit="1" curr="EUR">369,95</Rate><Rate unit="100" curr="JPY">212,59</Rate></Day></MNBExchangeRates>';
    const body = `<soap:Envelope><soap:Body><GetCurrentExchangeRatesResponse><GetCurrentExchangeRatesResult>${inner.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</GetCurrentExchangeRatesResult></GetCurrentExchangeRatesResponse></soap:Body></soap:Envelope>`;
    const l = src('mnb').parse(body, null);
    expect(row(l, 'EUR')?.perUnit).toBe(369.95);
    expect(row(l, 'JPY')).toMatchObject({ quoted: 212.59, units: 100 });
    expect(row(l, 'JPY')!.perUnit).toBeCloseTo(2.1259, 10);
  });

  it('BNR: multiplier attribute and the day filter', () => {
    const xml = '<DataSet><Body><Cube date="2026-12-03"><Rate currency="EUR">5.3400</Rate></Cube><Cube date="2026-12-04"><Rate currency="EUR">5.3489</Rate><Rate currency="HUF" multiplier="100">1.4458</Rate></Cube></Body></DataSet>';
    expect(row(src('bnr').parse(xml, '2026-12-03'), 'EUR')?.perUnit).toBe(5.34);
    const l = src('bnr').parse(xml, '2026-12-05');
    expect(l?.date).toBe('2026-12-04');
    expect(row(l, 'HUF')!.perUnit).toBeCloseTo(0.014458, 10);
    expect(src('bnr').parse(xml, '2026-12-01')).toBeNull();
  });

  it('Riksbank: only SEKxxxPMI series, closed series fall out', () => {
    const json = JSON.stringify([
      { seriesId: 'SEKEURPMI', date: '2026-12-04', value: 11.236 },
      { seriesId: 'SEKDEMPMI', date: '2001-12-28', value: 4.8 },
      { seriesId: 'SEKETT', date: '2026-12-04', value: 1 },
    ]);
    const l = src('riksbank').parse(json, null);
    expect(l?.rows.map((r) => r.code)).toEqual(['EUR']);
  });

  it('Nationalbanken: DKK per 100 units', () => {
    const xml = '<exchangerates type="Exchange rates" author="Danmarks Nationalbank" refcur="DKK" refamt="1"><dailyrates id="2026-12-04"><currency code="EUR" desc="Euro" rate="747.31" /><currency code="USD" desc="US dollars" rate="691.89" /></dailyrates></exchangerates>';
    const l = src('nationalbanken').parse(xml, null);
    expect(l?.date).toBe('2026-12-04');
    expect(row(l, 'EUR')).toMatchObject({ quoted: 747.31, units: 100 });
    expect(row(l, 'EUR')!.perUnit).toBeCloseTo(7.4731, 10);
  });

  it('Norges Bank: UNIT_MULT is a power of ten', () => {
    const csv = [
      'FREQ;Frequency;BASE_CUR;Base Currency;QUOTE_CUR;Quote Currency;TENOR;Tenor;DECIMALS;CALCULATED;UNIT_MULT;Unit Multiplier;COLLECTION;Collection Indicator;TIME_PERIOD;OBS_VALUE',
      'B;Business;EUR;Euro;NOK;Norwegian krone;SP;Spot;4;false;0;Units;C;ECB;2026-12-04;10.7485',
      'B;Business;JPY;Japanese yen;NOK;Norwegian krone;SP;Spot;4;false;2;Hundreds;C;ECB;2026-12-04;6.1791',
      'B;Business;RUB;Russian ruble;NOK;Norwegian krone;SP;Spot;4;false;2;Hundreds;C;ECB;2022-02-25;12.0',
    ].join('\n');
    const l = src('norges-bank').parse(csv, null);
    expect(l?.rows.map((r) => r.code)).toEqual(['EUR', 'JPY']);
    expect(row(l, 'JPY')!.perUnit).toBeCloseTo(0.061791, 10);
  });

  it('HMRC: month from the Period header, one row per currency', () => {
    const xml = '<exchangeRateMonthList Period="01/Dec/2026 to 31/Dec/2026"><exchangeRate><countryName>France</countryName><currencyCode>EUR</currencyCode><rateNew>1.2003</rateNew></exchangeRate><exchangeRate><countryName>Germany</countryName><currencyCode>EUR</currencyCode><rateNew>1.2003</rateNew></exchangeRate><exchangeRate><countryName>USA</countryName><currencyCode>USD</currencyCode><rateNew>1.3158</rateNew></exchangeRate></exchangeRateMonthList>';
    const l = src('hmrc').parse(xml, null);
    expect(l?.date).toBe('2026-12-01');
    expect(l?.rows).toHaveLength(2);
    expect(row(l, 'USD')!.perUnit).toBeCloseTo(1 / 1.3158, 10);
  });

  it('RBA: only AUD-based items', () => {
    const item = (cur: string, base: string, v: string) =>
      `<item rdf:about="x"><cb:statistics><cb:exchangeRate><cb:observation><cb:value>${v}</cb:value></cb:observation><cb:baseCurrency>${base}</cb:baseCurrency><cb:targetCurrency>${cur}</cb:targetCurrency><cb:observationPeriod><cb:period>2026-12-04</cb:period></cb:observationPeriod></cb:exchangeRate></cb:statistics></item>`;
    const l = src('rba').parse(`<rdf:RDF>${item('USD', 'AUD', '0.6604')}${item('XXX', 'USD', '1')}</rdf:RDF>`, null);
    expect(l?.rows.map((r) => r.code)).toEqual(['USD']);
    expect(row(l, 'USD')!.perUnit).toBeCloseTo(1 / 0.6604, 10);
  });

  it('Bank of Canada: FXxxxCAD keys', () => {
    const json = JSON.stringify({ observations: [{ d: '2026-12-03', FXUSDCAD: { v: '1.4200' } }, { d: '2026-12-04', FXUSDCAD: { v: '1.4213' }, FXEURCAD: { v: '1.5396' } }] });
    expect(row(src('bank-of-canada').parse(json, '2026-12-03'), 'USD')?.perUnit).toBe(1.42);
    expect(src('bank-of-canada').parse(json, null)?.rows).toHaveLength(2);
  });

  it('US Treasury: newest quarter on or before the day, labels as codes', () => {
    const json = JSON.stringify({
      data: [
        { country_currency_desc: 'Euro Zone-Euro', exchange_rate: '0.881', record_date: '2026-09-30' },
        { country_currency_desc: 'Euro Zone-Euro', exchange_rate: '0.851', record_date: '2026-06-30' },
      ],
    });
    expect(row(src('us-treasury').parse(json, '2026-08-01'), 'Euro Zone-Euro')?.quoted).toBe(0.851);
    expect(src('us-treasury').parse(json, null)?.date).toBe('2026-09-30');
  });

  it('ESTV: Swiss date, units from <waehrung>, lowercase code attribute ignored', () => {
    const dev = (code: string, unit: string, v: string) => `<devise code="${code}"><land_en>x</land_en><waehrung>${unit}</waehrung><kurs>${v}</kurs></devise>`;
    const xml = `<?xml version="1.0"?><wechselkurse xmlns="https://www.backend-rates.bazg.admin.ch/xmldaily"><datum>04.12.2026</datum><zeit>07:00:04</zeit><gueltigkeit>05.12.2026,06.12.2026,07.12.2026</gueltigkeit>${dev('eur', '1 EUR', '0.93055')}${dev('jpy', '100 JPY', '0.55812')}${dev('xxx', 'n/a', '1')}</wechselkurse>`;
    const l = src('estv').parse(xml, '2026-12-06');
    expect(l?.date).toBe('2026-12-04');
    expect(l?.rows.map((r) => r.code)).toEqual(['EUR', 'JPY']);
    expect(row(l, 'EUR')).toMatchObject({ quoted: 0.93055, units: 1, perUnit: 0.93055 });
    expect(row(l, 'JPY')!.perUnit).toBeCloseTo(0.0055812, 10);
    expect(src('estv').parse(xml, '2026-12-03')).toBeNull();
    expect(src('estv').request('2026-12-06').url).toBe('https://www.backend-rates.bazg.admin.ch/api/xmldaily?d=20261206&locale=en');
  });
});

describe('fetchRateList', () => {
  const ok = (body: string) => new Response(body, { status: 200 });

  it('retries the previous BNR year file when the year has no list yet', async () => {
    const prev = '<Cube date="2025-12-31"><Rate currency="EUR">5.0985</Rate></Cube>';
    const fetchImpl = vi.fn(async (url: string) => ok(url.includes('2025') ? prev : '<DataSet></DataSet>'));
    const l = await fetchRateList(src('bnr'), '2026-01-01', fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(l?.date).toBe('2025-12-31');
  });

  it('returns null on a network error or an HTTP error', async () => {
    expect(await fetchRateList(src('nbp'), null, async () => { throw new Error('down'); })).toBeNull();
    expect(await fetchRateList(src('nbp'), null, async () => new Response('', { status: 404 }))).toBeNull();
  });

  it('sends the MNB SOAP request as POST', async () => {
    const fetchImpl = vi.fn(async () => ok(''));
    await fetchRateList(src('mnb'), '2026-12-04', fetchImpl);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://www.mnb.hu/arfolyamok.asmx');
    expect(init.method).toBe('POST');
    expect(String(init.body)).toContain('<web:endDate>2026-12-04</web:endDate>');
  });
});

describe('vatRateSourceForHome', () => {
  it('routes PLN to NBP and RON to BNR, both from the day before', () => {
    expect(vatRateSourceForHome('PLN')).toMatchObject({ spec: { id: 'nbp' }, rule: { list: 'before' } });
    expect(vatRateSourceForHome('ron')).toMatchObject({ spec: { id: 'bnr' }, rule: { list: 'before' } });
  });
  it('leaves homes without a statutory list to the caller', () => {
    for (const home of ['HUF', 'SEK', 'DKK', 'GBP', 'EUR', 'CZK', 'XXX']) expect(vatRateSourceForHome(home)).toBeNull();
  });
});

describe('homeRateSource', () => {
  it('keeps the statutory list and its day rule', () => {
    expect(homeRateSource('PLN')).toMatchObject({ spec: { id: 'nbp' }, list: 'before', statutory: true });
    expect(homeRateSource('RON')).toMatchObject({ spec: { id: 'bnr' }, list: 'before', statutory: true });
  });
  it("otherwise takes the home currency's own publisher on the tax point", () => {
    const expected: Record<string, string> = {
      GBP: 'hmrc',
      SEK: 'riksbank',
      HUF: 'mnb',
      DKK: 'nationalbanken',
      NOK: 'norges-bank',
      AUD: 'rba',
      CAD: 'bank-of-canada',
      USD: 'us-treasury',
    };
    for (const [home, id] of Object.entries(expected)) expect(homeRateSource(home)).toMatchObject({ spec: { id }, list: 'on_or_before', statutory: false });
  });
  it('takes the ESTV list published before the tax point for CHF (a list applies from the next day)', () => {
    expect(homeRateSource('CHF')).toMatchObject({ spec: { id: 'estv' }, list: 'before', statutory: false });
  });
  it('leaves CZK, EUR and currencies without a source to the caller', () => {
    for (const home of ['CZK', 'EUR', 'NZD', 'SGD', 'HKD', 'XXX']) expect(homeRateSource(home)).toBeNull();
  });
});

describe('rateRowFor', () => {
  it('finds ISO codes, and the US Treasury list by its labels', () => {
    const list: RateList = {
      date: '2026-09-30',
      rows: [
        { code: 'Euro Zone-Euro', perUnit: 1 / 0.85, quoted: 0.85, units: 1 },
        { code: 'EUR', perUnit: 4.2, quoted: 4.2, units: 1 },
      ],
    };
    expect(rateRowFor(src('us-treasury'), list, 'eur')?.quoted).toBe(0.85);
    expect(rateRowFor(src('nbp'), list, 'eur')?.quoted).toBe(4.2);
    expect(rateRowFor(src('us-treasury'), list, 'XYZ')).toBeUndefined();
  });
});
