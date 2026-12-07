import type { CountryPack, Source } from '../types.js';
import { jpDeadlines, jpHolidays } from './dates.js';
import {
  isValidJpBankAccount,
  isValidJpCorporateNumber,
  isValidJpInvoiceRegistrationNumber,
  normalizeJpCorporateNumber,
  normalizeJpInvoiceRegistrationNumber,
} from './tax-ids.js';

const INVOICE_SYSTEM: Source = {
  title: 'National Tax Agency – qualified invoice system (インボイス制度)',
  url: 'https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/invoice.htm',
};
const RATES: Source = {
  title: 'National Tax Agency – consumption tax rates and the reduced rate',
  url: 'https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/index.htm',
};
const CORPORATE_NUMBER: Source = {
  title: 'National Tax Agency – Corporate Number Publication Site (check digit)',
  url: 'https://www.houjin-bangou.nta.go.jp/en/',
};
const INVOICE_REGISTRY: Source = {
  title: 'Qualified Invoice Issuer Publication Site (Web-API)',
  url: 'https://www.invoice-kohyo.nta.go.jp/',
};
const HOLIDAYS: Source = {
  title: 'Cabinet Office – national holidays (国民の祝日について)',
  url: 'https://www8.cao.go.jp/chosei/shukujitsu/gaiyou.html',
};
const TRANSITIONAL_2026: Source = {
  title: 'NTA Q&A 問113 – transitional input credit 80/70/50/30 % (令和8年4月改訂)',
  url: 'https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/pdf/qa/113.pdf',
};
const REFORM_2026: Source = {
  title: 'NTA – 令和8年度 税制改正 (2割特例, 3割特例, transitional measures)',
  url: 'https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/invoice-review/index.htm',
};
const ACT_57_4: Source = {
  title: '消費税法 art. 57-4 (e-Gov)',
  url: 'https://laws.e-gov.go.jp/law/363AC0000000108',
};
const QA_ITEMS: Source = {
  title: 'NTA Q&A 問54 – required items of a qualified invoice (令和6年4月改訂)',
  url: 'https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/pdf/qa/54.pdf',
};
const QA_ROUNDING: Source = {
  title: 'NTA Q&A 問57 – rounding once per rate per invoice (令和6年4月改訂)',
  url: 'https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/pdf/qa/57.pdf',
};
const QA_REDUCED_MARK: Source = {
  title: 'NTA Q&A 問73 – marking reduced-rate items (令和5年10月改訂)',
  url: 'https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/pdf/qa/73.pdf',
};
const QA_FOREIGN_CURRENCY: Source = {
  title: 'NTA Q&A 問68 – foreign-currency invoices: tax in yen',
  url: 'https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/pdf/qa/68.pdf',
};
const QA_REGISTRATION: Source = {
  title: 'NTA Q&A 問18 – registration number format',
  url: 'https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/pdf/qa/18.pdf',
};
const QA_FORM: Source = {
  title: 'NTA Q&A 問25 – no prescribed form or title',
  url: 'https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/pdf/qa/25.pdf',
};
const DUE_DATES: Source = {
  title: 'National Tax Agency – 納期限 (due dates of returns and payments)',
  url: 'https://www.nta.go.jp/taxes/nozei/nofu/24200042/noufu_kigen.htm',
};

export const JP: CountryPack = {
  code: 'JP',
  name: 'Japan',
  region: 'apac',
  euMember: false,
  currency: 'JPY',
  currencyMinorUnits: 0,
  timeZone: 'Asia/Tokyo',
  locales: ['ja', 'en'],
  taxIds: [
    {
      kind: 'vat',
      label: { ja: '登録番号', en: 'Invoice registration number' },
      // The National Tax Agency's own number.
      example: 'T7000012050002',
      normalize: normalizeJpInvoiceRegistrationNumber,
      validate: isValidJpInvoiceRegistrationNumber,
      requiredOnInvoice: true,
      source: QA_REGISTRATION,
    },
    {
      kind: 'company',
      label: { ja: '法人番号', en: 'Corporate number' },
      example: '7000012050002',
      normalize: normalizeJpCorporateNumber,
      validate: isValidJpCorporateNumber,
      requiredOnInvoice: false,
      source: CORPORATE_NUMBER,
    },
  ],
  indirectTax: {
    kind: 'vat',
    name: { ja: '消費税', en: 'Consumption tax' },
    rateSets: [
      {
        validFrom: '2014-04-01',
        rates: [{ rate: 8, kind: 'standard', appliesTo: '6.3 % national + 1.7 % local' }],
      },
      {
        validFrom: '2019-10-01',
        rates: [
          { rate: 10, kind: 'standard', appliesTo: '7.8 % national + 2.2 % local' },
          {
            rate: 8,
            kind: 'reduced',
            appliesTo: 'food and drink except alcohol and eating in; newspapers delivered twice a week or more (6.24 % + 1.76 %)',
          },
          { rate: 0, kind: 'zero', appliesTo: 'exports (Consumption Tax Act art. 7)' },
        ],
      },
    ],
    // Consumption Tax Act art. 9: exempt when taxable sales in the base period
    // (two years earlier) were JPY 10M or less. An exempt business cannot
    // register, so its invoices carry no registration number and no tax.
    smallBusiness: {
      threshold: 10_000_000,
      currency: 'JPY',
      invoiceNote: {
        ja: '当社は適格請求書発行事業者ではありません。',
        en: 'We are not a registered qualified invoice issuer.',
      },
      source: INVOICE_SYSTEM,
    },
    reverseChargeNote: {
      crossBorder: {
        ja: '特定課税仕入れ（リバースチャージ）の対象です。',
        en: 'Subject to the reverse charge on specified taxable purchases.',
      },
    },
    source: RATES,
  },
  invoice: {
    // No form or title is prescribed (NTA Q&A 問25: 「その名称を問わず」);
    // 請求書 is customary. Content per Consumption Tax Act art. 57-4(1), in
    // the NTA's wording of Q&A 問54. The simplified invoice (適格簡易請求書,
    // art. 57-4(2)) is open to retail, restaurants, taxis and similar, not
    // by amount. The law asks for the transaction date, not an issue date;
    // a period may stand in for it on a monthly invoice.
    requirements: [
      { field: 'supplier_name', rule: 'Consumption Tax Act art. 57-4(1)(i)' },
      { field: 'supplier_vat_id', when: 'tax_registered', rule: 'art. 57-4(1)(i)' },
      { field: 'supply_date', rule: 'art. 57-4(1)(ii)' },
      { field: 'line_description', rule: 'art. 57-4(1)(iii) – mark reduced-rate items' },
      { field: 'tax_rate_per_line', rule: 'art. 57-4(1)(iv) – totals grouped by rate, with the rate' },
      { field: 'tax_amount_per_rate', rule: 'art. 57-4(1)(v) – rounded once per rate' },
      { field: 'customer_name', rule: 'art. 57-4(1)(vi), not on a simplified invoice' },
      { field: 'tax_in_local_currency', when: 'cross_border', rule: 'NTA Q&A 問68, 基通1-8-16: the tax amount in yen' },
      { field: 'invoice_number' },
      { field: 'issue_date' },
      { field: 'total_with_tax' },
    ],
    numbering: { gapless: false, multipleSeries: true },
    language: { default: 'ja' },
    // A foreign-currency invoice must state the consumption tax in yen (Q&A 問68).
    homeCurrencyTaxRequired: true,
    // Cabinet Order art. 70-10: the tax is the per-rate total times 10/100
    // (or 10/110 of the tax-inclusive total), rounded once per rate per
    // invoice; rounding per line and then adding up is not allowed (Q&A
    // 問57). The direction is the business's choice; truncation (切捨て) is
    // the common one.
    taxRounding: {
      scope: 'per_rate_per_invoice',
      mode: 'down',
      rule: '消費税法施行令 art. 70-10, NTA Q&A 問57',
      source: QA_ROUNDING,
    },
    // Q&A 問73: a symbol with a legend such as 「※印は軽減税率対象商品」
    // satisfies 「軽減対象資産の譲渡等である旨」 (基通1-8-4).
    reducedRateMark: {
      mark: '※',
      legend: { ja: '※は軽減税率（8%）対象', en: '※ Reduced rate (8 %) item' },
      rule: 'Consumption Tax Act art. 57-4(1)(iii), NTA Q&A 問73',
      source: QA_REDUCED_MARK,
    },
    retentionYears: 7,
    source: INVOICE_SYSTEM,
  },
  // Peppol (JP PINT) exists but is voluntary; no mandate.
  einvoicing: [],
  payments: {
    iban: false,
    validateDomesticAccount: isValidJpBankAccount,
    reference: 'free_text',
    localMethods: ['furikomi', 'konbini', 'credit_card'],
  },
  registry: {
    name: 'NTA Qualified Invoice Issuer Publication Site',
    url: 'https://www.invoice-kohyo.nta.go.jp/',
    api: {
      url: 'https://www.invoice-kohyo.nta.go.jp/web-api/index.html',
      auth: 'api_key',
      notes: 'Free; needs an application ID from the NTA. The Corporate Number Web-API (houjin-bangou.nta.go.jp) works the same way.',
    },
  },
  holidays: jpHolidays,
  deadlines: jpDeadlines,
  supportLevel: 'pack',
  verifiedAt: '2026-12-07',
  caveats: [
    'Tax is rounded down (切捨て) once per rate per invoice. The law lets the business pick the direction (Q&A 問57); Billanta offers truncation only.',
    'Transitional input credit for purchases from non-registered suppliers (Q&A 問113, 令和8年4月改訂): 80 % to 2026-09-30, 70 % to 2028-09-30, 50 % to 2030-09-30, 30 % to 2031-09-30, then none. From tax periods starting 2026-10-01 the cap per non-registered supplier is JPY 100M a year.',
    'Other transitional measures (NTA 令和8年度 reform page): the 2割特例 (pay 20 % of output tax) runs to the tax period that includes 2026-09-30; sole proprietors with base-period sales of JPY 10M or less get a 3割特例 (30 %) for the 2027 and 2028 returns, corporations do not. The small-amount rule (purchases under JPY 10,000 need no qualified invoice, base-period sales ≤ JPY 100M) runs to 2029-09-30; not re-checked.',
    'Sole proprietors’ registration numbers (T + 13 digits, not the My Number, Q&A 問18) are checked with the corporate number check digit. No NTA source says they carry one; the NTA lookup API only checks "T + 13 digits". If a real number fails, relax the validator.',
    'Electronic invoices must be stored per the Electronic Bookkeeping Act (電子帳簿保存法) since 2024-01-01: search by date, amount and counterparty, tamper evidence. Not modelled.',
    'Retention 7 years from the day after the return due date (Cabinet Order art. 70-5); some losses carry forward 10 years for corporations.',
    'Foreign-currency invoices must state the tax in yen (Q&A 問68). Billanta prints it from the exchange rate set on the invoice; the Q&A allows four conversion orders and Billanta converts the rounded tax of each rate.',
    'The buyer’s name is required (art. 57-4(1)(vi)); the NTA examples write 御中 after a company name, but no form is prescribed, so the PDF prints the name as entered.',
    'Equinox holidays are official for 2026 and 2027; other years use an astronomical approximation. Holiday rules are wrong for 2019–2021 (one-off moves). Banks also close 31 Dec – 3 Jan, which is not a national holiday.',
    'There is no national payment QR for invoices (JPQR is for merchant payments); bank transfer (振込) is the norm, payers usually bear the fee.',
    'Deadlines cover individuals and March-year-end corporations only (the latter opt-in); interim consumption tax returns and payment dates by direct debit are not listed.',
  ],
  sources: [
    INVOICE_SYSTEM,
    ACT_57_4,
    QA_ITEMS,
    QA_ROUNDING,
    QA_REDUCED_MARK,
    QA_FOREIGN_CURRENCY,
    QA_REGISTRATION,
    QA_FORM,
    RATES,
    CORPORATE_NUMBER,
    INVOICE_REGISTRY,
    HOLIDAYS,
    DUE_DATES,
    TRANSITIONAL_2026,
    REFORM_2026,
  ],
};
