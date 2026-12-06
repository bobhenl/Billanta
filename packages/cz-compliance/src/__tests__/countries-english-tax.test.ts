import { describe, expect, it } from 'vitest';
import { AU } from '../countries/au/index.js';
import { CA } from '../countries/ca/index.js';
import { countryPackProblems } from '../countries/contract.js';
import { GB } from '../countries/gb/index.js';
import { HK } from '../countries/hk/index.js';
import { IE } from '../countries/ie/index.js';
import { NZ } from '../countries/nz/index.js';
import { SG } from '../countries/sg/index.js';
import type { CountryPack, ReturnPeriodTotals } from '../countries/types.js';
import { US } from '../countries/us/index.js';
import { countryFeatures } from '../country-profile.js';
import { chosenPackTaxKeys, defaultPackTaxKeys, packTaxCalendar, packTaxCalendarKinds, upcomingPackDeadlines } from '../pack-tax-calendar.js';

const PACKS = [US, GB, AU, NZ, CA, IE, SG, HK];

const dates = (pack: CountryPack, year: number, key: string) =>
  pack.taxCalendar!.deadlines(year).filter((d) => d.key === key).map((d) => d.date);

const kind = (pack: CountryPack, key: string) => pack.taxCalendar!.kinds.find((k) => k.key === key);

// Every bucket differs, so a box that reads the wrong one shows up.
const TOTALS: ReturnPeriodTotals = {
  sales: { standardNet: 1000, tax: 200, zeroNet: 300, exemptNet: 50, euNet: 400 },
  purchases: { net: 600, tax: 90 },
  byRate: [
    { rate: 20, net: 1000, tax: 200 },
    { rate: 0, net: 700, tax: 0 },
    { rate: null, net: 50, tax: 0 },
  ],
};

const boxes = (pack: CountryPack, totals = TOTALS) =>
  Object.fromEntries(pack.returnSummary!.boxes(totals).map((b) => [b.code, b.amount]));

describe('English-speaking packs: tax calendar contract', () => {
  it.each(PACKS.map((p) => [p.code, p] as const))('%s has a keyed calendar that passes the contract', (_c, pack) => {
    expect(pack.taxCalendar).toBeDefined();
    expect(pack.deadlines).toBeUndefined();
    expect(pack.defaults).toBeDefined();
    expect(countryPackProblems(pack)).toEqual([]);
  });

  it('flags a duplicate key, a foreign prefix and an unsorted list', () => {
    const cal = GB.taxCalendar!;
    const broken: CountryPack = {
      ...GB,
      taxCalendar: {
        kinds: [...cal.kinds, cal.kinds[0]!, { ...cal.kinds[0]!, key: 'us.vat' }],
        deadlines: (y) => [...cal.deadlines(y)].reverse(),
      },
    };
    const problems = countryPackProblems(broken).join('\n');
    expect(problems).toContain(`calendar key ${cal.kinds[0]!.key} twice`);
    expect(problems).toContain('calendar key us.vat');
    expect(problems).toContain('deadlines not sorted');
  });

  it('flags a deadline whose key has no kind and bad defaults', () => {
    const broken: CountryPack = {
      ...IE,
      taxCalendar: { kinds: IE.taxCalendar!.kinds, deadlines: () => [{ key: 'ie.nope', date: '2026-01-01' }] },
      defaults: { fiscalYearStart: '13-01', paymentTermsDays: 0, documentLocale: 'en-IE' },
    };
    const problems = countryPackProblems(broken);
    expect(problems).toContain('deadline key ie.nope has no kind');
    expect(problems).toContain('fiscal year start 13-01');
    expect(problems).toContain('payment terms 0');
  });
});

describe('GB calendar', () => {
  it('puts quarterly VAT one month and seven days after the quarter, without a weekend roll', () => {
    expect(dates(GB, 2026, 'gb.vat_quarterly')).toEqual(['2026-02-07', '2026-05-07', '2026-08-07', '2026-11-07']);
    expect(dates(GB, 2026, 'gb.vat_quarterly_jan')).toEqual(['2026-03-07', '2026-06-07', '2026-09-07', '2026-12-07']);
    expect(dates(GB, 2026, 'gb.vat_monthly')).toHaveLength(12);
  });

  it('lists Self Assessment on 31 January and the second payment on account on 31 July', () => {
    expect(dates(GB, 2026, 'gb.self_assessment')).toEqual(['2026-01-31']);
    expect(dates(GB, 2026, 'gb.self_assessment_poa')).toEqual(['2026-07-31']);
    expect(dates(GB, 2026, 'gb.self_assessment_register')).toEqual(['2026-10-05']);
    expect(dates(GB, 2026, 'gb.self_assessment_paper')).toEqual(['2026-10-31']);
  });

  it('starts MTD for Income Tax updates with the quarter from 6 April 2026', () => {
    expect(dates(GB, 2026, 'gb.mtd_itsa_update')).toEqual(['2026-08-07', '2026-11-07']);
    expect(dates(GB, 2027, 'gb.mtd_itsa_update')).toEqual(['2027-02-07', '2027-05-07', '2027-08-07', '2027-11-07']);
  });

  it('shows VAT only to VAT-registered companies by default', () => {
    expect(kind(GB, 'gb.vat_quarterly')).toMatchObject({ shownByDefault: 'tax_registered', taxRegisteredOnly: true });
    expect(kind(GB, 'gb.vat_monthly')?.shownByDefault).toBe('opt_in');
    expect(kind(GB, 'gb.self_assessment')?.shownByDefault).toBe('all');
  });
});

describe('US calendar', () => {
  it('lists the return on 15 April and Form 941 at the end of the month after each quarter', () => {
    expect(dates(US, 2026, 'us.income_tax_return')).toEqual(['2026-04-15']);
    // 31 January and 31 October 2026 are Saturdays.
    expect(dates(US, 2026, 'us.form_941')).toEqual(['2026-02-02', '2026-04-30', '2026-07-31', '2026-11-02']);
    expect(dates(US, 2026, 'us.form_w2')).toEqual(['2026-02-02']);
  });

  it('gives the January estimate the September–December period of the previous year', () => {
    const jan = US.taxCalendar!.deadlines(2026).find((d) => d.key === 'us.estimated_tax');
    expect(jan?.period).toEqual({ from: '2025-09-01', to: '2025-12-31' });
  });
});

describe('AU calendar', () => {
  it('rolls the income tax return and payment off the weekend', () => {
    // 31 October and 21 November 2026 are Saturdays.
    expect(dates(AU, 2026, 'au.income_tax_return')).toEqual(['2026-11-02']);
    expect(dates(AU, 2026, 'au.income_tax_payment')).toEqual(['2026-11-23']);
  });

  it('puts monthly BAS on the 21st and uses the July–June income year', () => {
    expect(dates(AU, 2026, 'au.bas_monthly')).toHaveLength(12);
    expect(dates(AU, 2026, 'au.bas_monthly')).toContain('2026-04-21');
    const ret = AU.taxCalendar!.deadlines(2026).find((d) => d.key === 'au.income_tax_return');
    expect(ret?.period).toEqual({ from: '2025-07-01', to: '2026-06-30' });
  });
});

describe('NZ calendar', () => {
  it('lists provisional tax and the income tax return', () => {
    expect(dates(NZ, 2026, 'nz.provisional_tax')).toEqual(['2026-01-15', '2026-05-07', '2026-08-28']);
    expect(dates(NZ, 2026, 'nz.income_tax_return')).toEqual(['2026-07-07']);
    expect(dates(NZ, 2026, 'nz.terminal_tax')).toEqual(['2026-02-09']);
    // 7 February 2030 is a Thursday: no move.
    expect(dates(NZ, 2030, 'nz.terminal_tax')).toEqual(['2030-02-07']);
  });

  it('puts six-monthly GST after the March and September periods', () => {
    expect(dates(NZ, 2026, 'nz.gst_six_monthly')).toEqual(['2026-05-07', '2026-10-28']);
  });
});

describe('CA calendar', () => {
  it('lists income tax instalments on the 15th of the quarter end months', () => {
    expect(dates(CA, 2026, 'ca.income_tax_instalment')).toEqual(['2026-03-16', '2026-06-15', '2026-09-15', '2026-12-15']);
  });
});

describe('IE calendar', () => {
  it('lists monthly VAT3, the RTD and Form 11', () => {
    expect(dates(IE, 2026, 'ie.vat3_monthly')).toHaveLength(12);
    expect(dates(IE, 2026, 'ie.vat_rtd')).toEqual(['2026-01-23']);
    expect(dates(IE, 2026, 'ie.income_tax')).toEqual(['2026-10-31']);
  });
});

describe('SG calendar', () => {
  it('puts Form B on 18 April for the previous calendar year', () => {
    const b = SG.taxCalendar!.deadlines(2026).find((d) => d.key === 'sg.form_b');
    expect(b).toEqual({ key: 'sg.form_b', date: '2026-04-18', period: { from: '2025-01-01', to: '2025-12-31' } });
  });
});

describe('HK calendar', () => {
  it('estimates the sole proprietor return 3 months after the first working day of May', () => {
    // 2026: 1 May is Labour Day, 2–3 May a weekend, so returns went out on 4 May.
    expect(dates(HK, 2026, 'hk.individual_return')).toEqual(['2026-08-04']);
    // 2027: 1–2 May are a weekend.
    expect(dates(HK, 2027, 'hk.individual_return')).toEqual(['2027-08-03']);
    expect(kind(HK, 'hk.individual_return')?.estimated).toBe(true);
  });

  it('has no return summary because Hong Kong has no indirect tax', () => {
    expect(HK.returnSummary).toBeUndefined();
  });
});

describe('return summaries', () => {
  it('maps GB VAT100 boxes 1–9', () => {
    expect(boxes(GB)).toEqual({ 1: 200, 2: null, 3: 200, 4: 90, 5: 110, 6: 1750, 7: 600, 8: null, 9: null });
  });

  it('maps the AU BAS with G1 including GST', () => {
    expect(boxes(AU)).toEqual({ G1: 1950, '1A': 200, '1B': 90 });
  });

  it('maps NZ GST101A, exempt sales left out of box 5', () => {
    const b = boxes(NZ);
    expect(b).toMatchObject({ 5: 1900, 6: 700, 7: 1200, 8: 156.52, 10: 156.52, 11: 690, 12: 90, 14: 90, 15: 66.52 });
    expect(b[9]).toBeNull();
  });

  it('maps CA GST34 lines 101–109', () => {
    expect(boxes(CA)).toEqual({ 101: 1750, 103: 200, 104: null, 105: 200, 106: 90, 107: null, 108: 90, 109: 110 });
  });

  it('splits IE VAT3 into payable and repayable', () => {
    expect(boxes(IE)).toMatchObject({ T1: 200, T2: 90, T3: 110, T4: 0, E1: null });
    expect(boxes(IE, { ...TOTALS, purchases: { net: 600, tax: 300 } })).toMatchObject({ T3: 0, T4: 100 });
  });

  it('maps SG GST F5 boxes 1–8 with exports as zero-rated', () => {
    expect(boxes(SG)).toEqual({ 1: 1000, 2: 700, 3: 50, 4: 1750, 5: 600, 6: 200, 7: 90, 8: 110 });
  });

  it('lists US sales tax by rate as entered', () => {
    expect(boxes(US)).toEqual({ '–': 50, '0 %': 700, '20 % net': 1000, '20 % tax': 200, 'Total net': 1750, 'Total tax': 200 });
  });

  it('links every summary to an official filing portal', () => {
    for (const p of PACKS.filter((x) => x.returnSummary)) expect(p.returnSummary!.portal.url).toMatch(/^https:\/\//);
  });
});

describe('defaults', () => {
  it('sets the local fiscal year start', () => {
    expect(Object.fromEntries(PACKS.map((p) => [p.code, p.defaults!.fiscalYearStart]))).toEqual({
      US: '01-01', GB: '04-06', AU: '07-01', NZ: '04-01', CA: '01-01', IE: '01-01', SG: '01-01', HK: '04-01',
    });
  });

  it('formats documents in the local English locale', () => {
    expect(PACKS.map((p) => p.defaults!.documentLocale)).toEqual(['en-US', 'en-GB', 'en-AU', 'en-NZ', 'en-CA', 'en-IE', 'en-SG', 'en-HK']);
  });
});

describe('pack tax calendar helpers', () => {
  it('serves pack countries only, never CZ or SK', () => {
    expect(packTaxCalendar('cz')).toBeNull();
    expect(packTaxCalendar('SK')).toBeNull();
    expect(packTaxCalendar('gb')).toBe(GB.taxCalendar);
    expect(countryFeatures('GB')).toMatchObject({ taxDeadlines: false, packTaxCalendar: true, packReturnSummary: true });
    expect(countryFeatures('HK')).toMatchObject({ packTaxCalendar: true, packReturnSummary: false });
    expect(countryFeatures('CZ')).toMatchObject({ taxDeadlines: true, packTaxCalendar: false, packReturnSummary: false });
  });

  it('defaults to the kinds for everyone plus the registered ones when registered', () => {
    expect(defaultPackTaxKeys('GB', false)).toEqual(['gb.self_assessment', 'gb.self_assessment_poa']);
    expect(defaultPackTaxKeys('GB', true)).toEqual(['gb.vat_quarterly', 'gb.self_assessment', 'gb.self_assessment_poa']);
    expect(packTaxCalendarKinds('GB', false).some((k) => k.key.startsWith('gb.vat'))).toBe(false);
  });

  it('keeps a saved choice but drops keys the country does not have', () => {
    expect(chosenPackTaxKeys('GB', null, true)).toEqual(defaultPackTaxKeys('GB', true));
    expect(chosenPackTaxKeys('GB', ['gb.vat_monthly', 'vat', 'us.estimated_tax'], true)).toEqual(['gb.vat_monthly']);
    expect(chosenPackTaxKeys('GB', ['gb.vat_monthly'], false)).toEqual([]);
    expect(chosenPackTaxKeys('GB', [], true)).toEqual([]);
  });

  it('lists upcoming deadlines across the new year, earliest first', () => {
    const list = upcomingPackDeadlines('GB', ['gb.vat_quarterly', 'gb.self_assessment'], '2026-12-20', 60);
    expect(list.map((d) => `${d.date} ${d.key}`)).toEqual(['2027-01-31 gb.self_assessment', '2027-02-07 gb.vat_quarterly']);
    expect(list[1]).toMatchObject({ period: { from: '2026-10-01', to: '2026-12-31' }, estimated: false });
    expect(list[0]!.source.url).toMatch(/^https:\/\/www\.gov\.uk\//);
  });

  it('marks the HK return as estimated and returns nothing for CZ', () => {
    expect(upcomingPackDeadlines('HK', ['hk.individual_return'], '2026-07-01', 60)[0]).toMatchObject({ date: '2026-08-04', estimated: true });
    expect(upcomingPackDeadlines('CZ', ['vat'], '2026-07-01', 60)).toEqual([]);
  });
});
