import { describe, expect, it } from 'vitest';
import {
  compareVatRates,
  feedFinding,
  hasFindings,
  packVatRates,
  parseTedbRates,
  staleReviews,
  tedbRequestBody,
  watchReport,
} from '../compliance-watch.js';
import { COUNTRY_PACKS } from '../countries/index.js';
import { AT } from '../countries/at/index.js';

const result = (state: string, type: 'STANDARD' | 'REDUCED', rateType: string, value?: number) =>
  `<vatRateResults><memberState>${state}</memberState><type>${type}</type><rate><type>${rateType}</type>${
    value == null ? '' : `<value>${value}</value>`
  }</rate><situationOn>2026-07-01+02:00</situationOn></vatRateResults>`;

const tedbAnswer = (...results: string[]) =>
  `<env:Envelope xmlns:env="http://schemas.xmlsoap.org/soap/envelope/"><env:Body><ns0:retrieveVatRatesRespMsg>${results.join('')}</ns0:retrieveVatRatesRespMsg></env:Body></env:Envelope>`;

describe('staleReviews', () => {
  it('flags packs past the limit, oldest first, and keeps the boundary day', () => {
    const packs = [
      { code: 'AA', verifiedAt: '2026-09-08' }, // exactly 90 days before
      { code: 'BB', verifiedAt: '2026-09-07' }, // 91
      { code: 'CC', verifiedAt: '2026-01-01' },
      { code: 'DD', verifiedAt: '2026-12-01' },
    ];
    expect(staleReviews(packs, '2026-12-07')).toEqual([
      { code: 'CC', verifiedAt: '2026-01-01', ageDays: 340 },
      { code: 'BB', verifiedAt: '2026-09-07', ageDays: 91 },
    ]);
  });

  it('every registered pack has a review date it can be measured from', () => {
    for (const pack of Object.values(COUNTRY_PACKS)) expect(Number.isNaN(Date.parse(pack.verifiedAt))).toBe(false);
  });
});

describe('parseTedbRates', () => {
  it('splits standard and other rates, maps EL to GR and drops zero and exemptions', () => {
    const parsed = parseTedbRates(
      tedbAnswer(
        result('AT', 'STANDARD', 'DEFAULT', 20),
        result('AT', 'REDUCED', 'REDUCED_RATE', 10),
        result('AT', 'REDUCED', 'REDUCED_RATE', 10),
        result('AT', 'REDUCED', 'SUPER_REDUCED_RATE', 4.9),
        result('AT', 'REDUCED', 'EXEMPTED', 0),
        result('AT', 'REDUCED', 'NOT_APPLICABLE'),
        result('EL', 'STANDARD', 'DEFAULT', 24),
        result('ES', 'STANDARD', 'DEFAULT', 21),
        result('ES', 'STANDARD', 'DEFAULT', 7)
      )
    );
    expect(Object.fromEntries(parsed)).toEqual({
      AT: { standard: [20], other: [10, 4.9] },
      GR: { standard: [24], other: [] },
      ES: { standard: [21, 7], other: [] },
    });
  });

  it('asks TEDB with its own code for Greece', () => {
    const body = tedbRequestBody(['GR', 'AT'], '2026-12-07');
    expect(body).toContain('<t:isoCode>EL</t:isoCode><t:isoCode>AT</t:isoCode>');
    expect(body).toContain('<t:situationOn>2026-12-07</t:situationOn>');
  });
});

describe('packVatRates', () => {
  it('takes the last nationwide set valid on the day', () => {
    // AT added 4.9 % on 1 Jul 2026, so the two days must give different sets.
    expect(packVatRates(AT, '2026-06-30')).toEqual({ code: 'AT', standard: 20, rates: [20, 13, 10] });
    expect(packVatRates(AT, '2026-07-01')).toEqual({ code: 'AT', standard: 20, rates: [20, 13, 10, 4.9] });
  });

  it('ignores a later regional set', () => {
    const pack = {
      code: 'XX',
      indirectTax: {
        ...AT.indirectTax,
        rateSets: [
          { validFrom: '2020-01-01', rates: [{ rate: 20, kind: 'standard' as const }] },
          { validFrom: '2021-01-01', subdivision: 'XX-01', rates: [{ rate: 7, kind: 'standard' as const }] },
        ],
      },
    };
    expect(packVatRates(pack, '2026-12-07')).toEqual({ code: 'XX', standard: 20, rates: [20] });
  });
});

describe('compareVatRates', () => {
  const official = new Map([
    ['AT', { standard: [20], other: [13, 10, 4.9] }],
    ['DE', { standard: [19], other: [7] }],
    ['FR', { standard: [20], other: [10, 5.5, 2.1, 0.9] }],
  ]);

  it('is quiet when the pack matches, and about explained regional rates', () => {
    const expected = [
      { code: 'AT', standard: 20, rates: [20, 13, 10, 4.9] },
      { code: 'FR', standard: 20, rates: [20, 10, 5.5, 2.1] },
    ];
    expect(compareVatRates(expected, official, { FR: [{ rates: [0.9] }] })).toEqual([]);
    // Without the explanation the same Corsica rate is reported.
    expect(compareVatRates(expected, official, {})).toEqual([{ code: 'FR', kind: 'missing_here', rates: [0.9] }]);
  });

  it('reports a changed standard rate, gaps on both sides and a country TEDB did not return', () => {
    const expected = [
      { code: 'DE', standard: 16, rates: [16, 7, 5] },
      { code: 'AT', standard: 20, rates: [20, 13, 10] },
      { code: 'LU', standard: 17, rates: [17] },
    ];
    expect(compareVatRates(expected, official, {})).toEqual([
      { code: 'DE', kind: 'standard_differs', ours: 16, official: [19] },
      { code: 'DE', kind: 'missing_here', rates: [19] },
      { code: 'DE', kind: 'missing_official', rates: [16, 5] },
      { code: 'AT', kind: 'missing_here', rates: [4.9] },
      { code: 'LU', kind: 'no_official_data' },
    ]);
  });
});

describe('feedFinding', () => {
  const list = (date: string, rows = 1) => ({ date, rows: Array.from({ length: rows }, () => ({ code: 'EUR', perUnit: 25, quoted: 25, units: 1 })) });

  it('accepts a fresh list and flags missing, empty and stuck ones by frequency', () => {
    const daily = { short: 'ECB', frequency: 'daily' as const };
    const monthly = { short: 'HMRC', frequency: 'monthly' as const };
    expect(feedFinding(daily, list('2026-11-27'), '2026-12-07')).toBeNull(); // 10 days
    expect(feedFinding(daily, list('2026-11-26'), '2026-12-07')).toEqual({ source: 'ECB', kind: 'stale', date: '2026-11-26', ageDays: 11 });
    expect(feedFinding(monthly, list('2026-11-01'), '2026-12-07')).toBeNull(); // 36 days is fine monthly
    expect(feedFinding(daily, null, '2026-12-07')).toEqual({ source: 'ECB', kind: 'unavailable' });
    expect(feedFinding(daily, list('2026-12-07', 0), '2026-12-07')).toEqual({ source: 'ECB', kind: 'unavailable' });
  });
});

describe('watchReport', () => {
  it('says so when everything matches', () => {
    const r = { day: '2026-12-07', stale: [], vat: [], feeds: [] };
    expect(hasFindings(r)).toBe(false);
    expect(watchReport(r)).toContain('Everything matches.');
  });

  it('lists each kind of finding', () => {
    const r = {
      day: '2026-12-07',
      stale: [{ code: 'JP', verifiedAt: '2026-01-01', ageDays: 340 }],
      vat: [{ code: 'CY', kind: 'missing_here' as const, rates: [3] }],
      feeds: [{ source: 'RBA', kind: 'unavailable' as const }],
    };
    expect(hasFindings(r)).toBe(true);
    const md = watchReport(r);
    expect(md).toContain('**CY**: TEDB lists 3 %, the pack does not.');
    expect(md).toContain('**RBA**: no list could be read.');
    expect(md).toContain('**JP**: last checked 2026-01-01 (340 days ago).');
  });
});
