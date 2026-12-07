import type { CountryPack, Source } from '../types.js';
import { krDeadlines, krHolidays } from './dates.js';
import { isValidKrBusinessNumber, normalizeKrBusinessNumber } from './tax-ids.js';

const VAT_ACT: Source = {
  title: '부가가치세법 (VAT Act) – art. 30 rate, art. 32 tax invoices, art. 60 penalties (law.go.kr)',
  url: 'https://www.law.go.kr/법령/부가가치세법',
};
const VAT_ACT_32: Source = {
  title: '부가가치세법 art. 32 – 세금계산서 (law.go.kr)',
  url: 'https://www.law.go.kr/법령/부가가치세법/제32조',
};
const VAT_DECREE: Source = {
  title: '부가가치세법 시행령 – art. 67 optional items, art. 68 e-tax invoice duty, art. 109 simplified taxpayers (law.go.kr)',
  url: 'https://www.law.go.kr/법령/부가가치세법시행령',
};
const VAT_RULES: Source = {
  title: '부가가치세법 시행규칙 art. 50 – ASP / ERP registration and NTS 표준인증 (law.go.kr)',
  url: 'https://www.law.go.kr/법령/부가가치세법시행규칙',
};
const NTS_ETAX: Source = {
  title: '국세청 – 전자세금계산서 (who must issue, transmission by the next day)',
  url: 'https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?cntntsId=7788&mi=415',
};
const NTS_CALENDAR: Source = {
  title: '국세청 세무일정 2026 (NTS tax calendar)',
  url: 'https://nts.go.kr/nts/ad/taxSchdul/selectList.do?mi=135747&taxYear=2026',
};
const BASIC_ACT: Source = {
  title: '국세기본법 art. 5 – deadlines on weekends and holidays (law.go.kr)',
  url: 'https://www.law.go.kr/법령/국세기본법/제5조',
};
const HOLIDAYS: Source = {
  title: '관공서의 공휴일에 관한 규정, amended 2026-04-30 (인사혁신처 press release)',
  url: 'https://www.mpm.go.kr/mpm/comm/newsPress/newsPressRelease/?cntId=4250&mode=view',
};
const HOLIDAYS_2027: Source = {
  title: '우주항공청 「2027년 월력요항」 (korea.kr, 2026-06-29)',
  url: 'https://m.korea.kr/briefing/pressReleaseView.do?newsId=156768474',
};
const KASI: Source = {
  title: 'KASI 천문우주지식정보 – 월력 data (not an official announcement)',
  url: 'https://astro.kasi.re.kr/life/post/calendarData?search_year=2027',
};
const HOMETAX: Source = {
  title: '홈택스 (NTS Hometax)',
  url: 'https://www.hometax.go.kr/',
};

/**
 * South Korea. Not ready for invoicing: every corporation, and every
 * individual business with KRW 80M or more of supply the year before, must
 * issue tax invoices electronically and transmit them to the NTS by the
 * next day. Billanta has no NTS transmission (see docs/country-packs.md).
 */
export const KR: CountryPack = {
  code: 'KR',
  name: 'South Korea',
  region: 'apac',
  euMember: false,
  currency: 'KRW',
  currencyMinorUnits: 0,
  timeZone: 'Asia/Seoul',
  locales: ['ko', 'en'],
  taxIds: [
    {
      kind: 'vat',
      label: { ko: '사업자등록번호', en: 'Business registration number' },
      // Samsung Electronics Co., Ltd., a listed company whose number is printed on its public filings.
      example: '124-81-00998',
      normalize: normalizeKrBusinessNumber,
      validate: isValidKrBusinessNumber,
      requiredOnInvoice: true,
      source: VAT_ACT_32,
    },
  ],
  indirectTax: {
    kind: 'vat',
    name: { ko: '부가가치세', en: 'VAT' },
    rateSets: [
      {
        // 부가가치세법 art. 30 (10 %), art. 21–24 (zero rate). The start date
        // is the current Act's, not when 10 % began (1977).
        validFrom: '2013-07-01',
        rates: [
          { rate: 10, kind: 'standard', appliesTo: 'goods and services (art. 30)' },
          { rate: 0, kind: 'zero', appliesTo: 'exports, services abroad, international transport (arts. 21–24)' },
        ],
      },
    ],
    source: VAT_ACT,
  },
  invoice: {
    // 필요적 기재사항 of art. 32(1); a tax invoice missing one of them is
    // penalised at 1 % of the supply value (art. 60(2)). Optional items
    // (addresses, business type, items, unit price, quantity, supply date)
    // are in the Enforcement Decree art. 67(2). The official form is 별지
    // 제14호서식 of the Enforcement Rules.
    title: { standard: { ko: '세금계산서', en: 'Tax invoice' } },
    requirements: [
      { field: 'document_title', rule: 'Enforcement Rules art. 49, form 14' },
      { field: 'supplier_vat_id', rule: '부가가치세법 art. 32(1)1' },
      { field: 'supplier_name', rule: 'art. 32(1)1' },
      { field: 'customer_vat_id', rule: 'art. 32(1)2 – or a 고유번호 / resident number for a non-business buyer' },
      { field: 'tax_amount_per_rate', rule: 'art. 32(1)3 – supply value and VAT' },
      { field: 'issue_date', rule: 'art. 32(1)4 – 작성 연월일' },
    ],
    numbering: { gapless: false, multipleSeries: true },
    homeCurrencyTaxRequired: false,
    retentionYears: 5,
    source: VAT_ACT_32,
  },
  einvoicing: [
    {
      scope: 'b2b',
      model: 'real_time_reporting',
      from: 'in_force',
      appliesTo:
        'all corporations; individual businesses whose taxable plus exempt supply in the previous year was KRW 80M or more, from 1 July of the following year (Enforcement Decree art. 68(1)–(2)). Transmission to the NTS by the day after issue (art. 68(7)).',
      formats: ['nts_etax_xml'],
      platform: 'NTS Hometax (directly, or through a registered ASP / ERP with NTS 표준인증)',
      source: NTS_ETAX,
    },
  ],
  payments: {
    iban: false,
    reference: 'free_text',
    localMethods: ['bank_transfer'],
  },
  registry: {
    name: 'NTS Hometax – 사업자등록 상태조회 (business status lookup)',
    url: 'https://www.hometax.go.kr/',
  },
  holidays: krHolidays,
  deadlines: krDeadlines,
  supportLevel: 'pack',
  verifiedAt: '2026-12-07',
  caveats: [
    'NOT READY: e-tax invoices (전자세금계산서) are mandatory for all corporations and for individuals with KRW 80M+ prior-year supply (taxable plus exempt), and must reach the NTS by the day after issue. Billanta cannot transmit. Penalties (art. 60(2)): 0.3 % / 0.5 % of the supply value for late / no transmission, 1 % for a paper invoice where an e-invoice was due.',
    'To transmit, Billanta would have to register as an issuing system with the NTS: NTS 표준인증 for the software (Enforcement Rules art. 50(2)), a risk management plan, system description and security pledge (art. 50(5)), and for an ASP issuing on behalf of others equity of KRW 200M or more (art. 50(6)). Each issuer also signs with its own certificate (공동인증서 or a business certificate). The alternative is a partnership with an existing certified ASP through its API. The current NTS notice with the certification criteria (국세청고시 2026-18 or 2026-26) was not read.',
    'Small individual businesses below KRW 80M may still issue paper tax invoices (art. 32(5)); whether an e-mailed PDF counts as a paper tax invoice was not confirmed, so Billanta should not offer it as one.',
    'Simplified taxpayers (간이과세자, supply under KRW 104M, Enforcement Decree art. 109) under KRW 48M issue receipts instead of tax invoices (art. 36). Not modelled: the pack has no small-business note.',
    'The 10-digit business registration number check digit is not published by the NTS; the widely used public algorithm is applied. The meaning of the middle digits (e.g. 81–88 for corporations) is unofficial and not used.',
    'A proposed 2026 tax law change would rename 작성 연월일 to 공급 연월일 for invoices issued from 2027-07-01; only secondary sources were found, so the requirement list follows the current Act.',
    'Retention of 5 years (국세기본법 art. 85-3) was not re-checked against the current text.',
    'Whether a foreign-currency invoice must state the VAT in KRW was not checked; homeCurrencyTaxRequired is false.',
    'Holidays: 2026 is built from KASI data (KASI says it is not an official announcement) plus the 2026-04-30 amendment (Labour Day, Constitution Day); 2027 from the 2027 월력요항. Other years return solar holidays only, and their deadlines carry no source.',
    'No Korean document language: a Korean PDF needs a Hangul font (Noto Sans KR, about 9.5 MB for regular and bold), which the Japanese font does not cover. Left out while KR is not ready.',
  ],
  sources: [VAT_ACT, VAT_ACT_32, VAT_DECREE, VAT_RULES, NTS_ETAX, NTS_CALENDAR, BASIC_ACT, HOLIDAYS, HOLIDAYS_2027, KASI, HOMETAX],
};
