import type { CountryTaxDeadline } from '../types.js';

/**
 * Public holidays under 관공서의 공휴일에 관한 규정 (as amended 2026-04-30:
 * Labour Day 5/1 and Constitution Day 7/17 are holidays again), with the
 * lunar holidays and substitute holidays (대체공휴일) as published: KASI
 * 월력요항 data for 2026 and 2027, 우주항공청 「2027년 월력요항」 (2026-06-29),
 * 인사혁신처 on the 2026 amendment. Weekend holidays are listed too. 2026-06-03
 * is the local election day (art. 2 item 10-2).
 */
const PUBLISHED: Readonly<Record<number, readonly string[]>> = {
  2026: [
    '2026-01-01', '2026-02-16', '2026-02-17', '2026-02-18', '2026-03-01', '2026-03-02', '2026-05-01',
    '2026-05-05', '2026-05-24', '2026-05-25', '2026-06-03', '2026-06-06', '2026-07-17', '2026-08-15',
    '2026-08-17', '2026-09-24', '2026-09-25', '2026-09-26', '2026-10-03', '2026-10-05', '2026-10-09',
    '2026-12-25',
  ],
  2027: [
    '2027-01-01', '2027-02-06', '2027-02-07', '2027-02-08', '2027-02-09', '2027-03-01', '2027-05-01',
    '2027-05-03', '2027-05-05', '2027-05-13', '2027-06-06', '2027-07-17', '2027-07-19', '2027-08-15',
    '2027-08-16', '2027-09-14', '2027-09-15', '2027-09-16', '2027-10-03', '2027-10-04', '2027-10-09',
    '2027-10-11', '2027-12-25', '2027-12-27',
  ],
};

/** Solar-calendar holidays only, without lunar ones, substitutes or elections: a fallback for unpublished years. */
const FIXED = ['01-01', '03-01', '05-01', '05-05', '06-06', '07-17', '08-15', '10-03', '10-09', '12-25'];

export function krHolidays(year: number): string[] {
  return [...(PUBLISHED[year] ?? FIXED.map((md) => `${year}-${md}`))];
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * 국세기본법 art. 5(1): a deadline on a Saturday, Sunday, public or
 * substitute holiday, or Labour Day moves to the next day that is none of
 * these.
 */
function nextFilingDay(date: string): string {
  const holidays = new Set(krHolidays(Number(date.slice(0, 4))));
  let d = date;
  for (;;) {
    const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
    if (wd !== 0 && wd !== 6 && !holidays.has(d)) return d;
    const t = new Date(`${d}T00:00:00Z`);
    t.setUTCDate(t.getUTCDate() + 1);
    d = t.toISOString().slice(0, 10);
  }
}

const NTS_SCHEDULE = (year: number) => ({
  title: `국세청 세무일정 ${year} (NTS tax calendar)`,
  url: `https://nts.go.kr/nts/ad/taxSchdul/selectList.do?mi=135747&taxYear=${year}`,
});
const CHECKED = '2026-12-07';

/**
 * VAT (부가가치세법 art. 48, 49): two six-month periods, final return within
 * 25 days after each (25 January, 25 July); corporations also file a
 * preliminary return for the first quarter of each period (25 April,
 * 25 October), while individuals and corporations with under KRW 150M
 * supply get a preliminary tax notice instead. Corporation tax for a
 * December year end by 31 March (법인세법 art. 60), comprehensive income tax
 * by 31 May (소득세법 art. 70). Dates move by 국세기본법 art. 5; the 2026
 * results match the NTS calendar (1/26, 4/27, 7/27, 10/26, 6/1).
 *
 * Only years with published holidays carry a source: without the lunar
 * holidays a moved date could be wrong, so other years are not shown.
 */
export function krDeadlines(year: number): CountryTaxDeadline[] {
  const sourced = year in PUBLISHED ? { source: NTS_SCHEDULE(year), checked: CHECKED } : {};
  const iso = (m: number, d: number) => nextFilingDay(`${year}-${pad(m)}-${pad(d)}`);
  return [
    {
      date: iso(1, 25),
      kind: 'vat_final_2',
      title: { ko: '부가가치세 확정신고 (제2기)', en: 'VAT final return (2nd period)' },
      appliesTo: { ko: '일반과세자, 전년 7–12월', en: 'general taxpayers, July–December of last year' },
      period: { from: `${year - 1}-07-01`, to: `${year - 1}-12-31` },
      ...sourced,
    },
    {
      date: iso(3, 31),
      kind: 'corporate_tax_dec_fy',
      title: { ko: '법인세 신고 (12월 결산법인)', en: 'Corporation tax return (December year end)' },
      appliesTo: { ko: '12월 결산법인', en: 'corporations with a December year end' },
      audience: 'everyone',
      optIn: true,
      ...sourced,
    },
    {
      date: iso(4, 25),
      kind: 'vat_preliminary_1',
      title: { ko: '부가가치세 예정신고 (제1기)', en: 'VAT preliminary return (1st period)' },
      appliesTo: { ko: '법인사업자, 1–3월', en: 'corporations, January–March' },
      period: { from: `${year}-01-01`, to: `${year}-03-31` },
      ...sourced,
    },
    {
      date: iso(5, 31),
      kind: 'income_tax_individual',
      title: { ko: '종합소득세 확정신고', en: 'Comprehensive income tax return' },
      appliesTo: { ko: '개인, 전년도 소득', en: 'individuals, last year’s income' },
      audience: 'sole_trader',
      ...sourced,
    },
    {
      date: iso(7, 25),
      kind: 'vat_final_1',
      title: { ko: '부가가치세 확정신고 (제1기)', en: 'VAT final return (1st period)' },
      appliesTo: { ko: '일반과세자, 1–6월', en: 'general taxpayers, January–June' },
      period: { from: `${year}-01-01`, to: `${year}-06-30` },
      ...sourced,
    },
    {
      date: iso(10, 25),
      kind: 'vat_preliminary_2',
      title: { ko: '부가가치세 예정신고 (제2기)', en: 'VAT preliminary return (2nd period)' },
      appliesTo: { ko: '법인사업자, 7–9월', en: 'corporations, July–September' },
      period: { from: `${year}-07-01`, to: `${year}-09-30` },
      ...sourced,
    },
  ];
}
