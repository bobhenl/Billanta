import type { CountryPack, Source } from '../types.js';
import { thDeadlines, thHolidays } from './dates.js';
import {
  formatThBranch,
  isValidThBankAccount,
  isValidThBranch,
  isValidThTaxId,
  normalizeThBranch,
  normalizeThTaxId,
} from './tax-ids.js';

const REVENUE_CODE: Source = {
  title: 'Revenue Code, Chapter 4 Value Added Tax (Revenue Department)',
  url: 'https://www.rd.go.th/english/37749.html',
};
const S86: Source = {
  title: 'ประมวลรัษฎากร มาตรา 86–86/4 – ใบกำกับภาษี (Revenue Department)',
  url: 'https://www.rd.go.th/5208.html',
};
const DG_199: Source = {
  title: 'ประกาศอธิบดีกรมสรรพากร เกี่ยวกับภาษีมูลค่าเพิ่ม ฉบับที่ 199 – buyer tax ID, head office / branch',
  url: 'https://www.rd.go.th/27982.html',
};
const DG_92: Source = {
  title: 'ประกาศอธิบดีกรมสรรพากร เกี่ยวกับภาษีมูลค่าเพิ่ม ฉบับที่ 92 – English in baht deemed approved',
  url: 'https://www.rd.go.th/3371.html',
};
const ORDER_86_2542: Source = {
  title: 'คำสั่งกรมสรรพากร ที่ ป.86/2542 – tax invoice content',
  url: 'https://www.rd.go.th/3568.html',
};
const VAT_DECREE_807: Source = {
  title: 'พระราชกฤษฎีกา ฉบับที่ 807 พ.ศ. 2569 – VAT 6.3 % (7 % with local tax) to 30 Sep 2027',
  url: 'https://www.rd.go.th/fileadmin/user_upload/kormor/newlaw/dc807.pdf',
};
const S83: Source = {
  title: 'ประมวลรัษฎากร มาตรา 83 – P.P.30 by the 15th of the following month',
  url: 'https://www.rd.go.th/5207.html',
};
const EFILING_MOF_7: Source = {
  title: 'ประกาศกระทรวงการคลัง (ฉบับที่ 7) – e-filing P.P.30 by the 23rd, returns due to 31 Jan 2027',
  url: 'https://www.rd.go.th/fileadmin/user_upload/kormor/newlaw/mofexpandfornet7A.pdf',
};
const THRESHOLD_432: Source = {
  title: 'พระราชกฤษฎีกา ฉบับที่ 432 – VAT registration threshold THB 1.8M',
  url: 'https://www.rd.go.th/22646.html',
};
const BOT_HOLIDAYS: Source = {
  title: 'Bank of Thailand – financial institutions’ holidays',
  url: 'https://www.bot.or.th/en/financial-institutions-holiday.html',
};
const ETAX: Source = {
  title: 'Revenue Department – e-Tax Invoice & e-Receipt',
  url: 'https://etax.rd.go.th/',
};
const EFILING_EXTENSION: Source = {
  title: '8-day e-filing extension to 31 Jan 2027 (Nishimura & Asahi)',
  url: 'https://www.nishimura.com/en/knowledge/publications/further-eight-day-extension-for-e-filing-tax-returns-and-online-tax-payments-in-thailand',
};

export const TH: CountryPack = {
  code: 'TH',
  name: 'Thailand',
  region: 'apac',
  euMember: false,
  currency: 'THB',
  currencyMinorUnits: 2,
  timeZone: 'Asia/Bangkok',
  locales: ['th', 'en'],
  taxIds: [
    {
      kind: 'vat',
      label: { th: 'เลขประจำตัวผู้เสียภาษีอากร', en: 'Tax ID' },
      // PTT Public Company Limited, a listed company.
      example: '0107544000108',
      normalize: normalizeThTaxId,
      validate: isValidThTaxId,
      requiredOnInvoice: true,
      source: S86,
    },
    {
      // Head office or branch of the seller and of a VAT-registered buyer,
      // on every tax invoice since 2015-01-01 (DG Notification No. 199).
      kind: 'other',
      key: 'branch',
      label: { th: 'สำนักงานใหญ่ / สาขา', en: 'Head office / branch' },
      term: 'branch',
      example: '00000',
      normalize: normalizeThBranch,
      validate: isValidThBranch,
      format: formatThBranch,
      requiredOnInvoice: true,
      source: DG_199,
    },
  ],
  indirectTax: {
    kind: 'vat',
    name: { th: 'ภาษีมูลค่าเพิ่ม', en: 'VAT' },
    // The statutory rate is 10 % (s. 80); royal decrees have cut it to 7 %
    // (6.3 % VAT + 0.7 % local tax) since 1999, renewed one year at a time.
    rateSets: [
      {
        validFrom: '1999-04-01',
        rates: [
          { rate: 7, kind: 'standard', appliesTo: 'goods and services (reduced from the statutory 10 % by royal decree)' },
          { rate: 0, kind: 'zero', appliesTo: 'exports and services used abroad (s. 80/1)' },
        ],
      },
    ],
    // s. 81/1 with Royal Decree No. 432: registration is compulsory above
    // THB 1.8M a year; a non-registrant may not issue tax invoices at all
    // (s. 86/13).
    smallBusiness: {
      threshold: 1_800_000,
      currency: 'THB',
      invoiceNote: {
        th: 'ผู้ขายไม่ได้จดทะเบียนภาษีมูลค่าเพิ่ม เอกสารนี้ไม่ใช่ใบกำกับภาษี',
        en: 'The seller is not VAT-registered; this document is not a tax invoice.',
      },
      source: THRESHOLD_432,
    },
    reverseChargeNote: {
      crossBorder: {
        th: 'ผู้รับบริการจากต่างประเทศนำส่งภาษีตามแบบ ภ.พ.36',
        en: 'VAT on services from abroad is self-assessed by the recipient on form P.P.36.',
      },
    },
    source: VAT_DECREE_807,
  },
  invoice: {
    // s. 86/4 requires the words "tax invoice" in a prominent place; s. 86/6
    // lets retailers issue an abbreviated one.
    title: {
      standard: { th: 'ใบกำกับภาษี', en: 'Tax Invoice' },
      simplified: { th: 'ใบกำกับภาษีอย่างย่อ', en: 'Abbreviated Tax Invoice' },
    },
    // Items (1)–(8) of s. 86/4; (8) is DG Notification No. 199 (buyer's tax
    // ID when registered, head office / branch of both parties, from
    // 2015-01-01). The seller's branch is the 'branch' tax ID above.
    requirements: [
      { field: 'document_title', rule: 'Revenue Code s. 86/4(1)' },
      { field: 'supplier_name', rule: 's. 86/4(2)' },
      { field: 'supplier_address', rule: 's. 86/4(2)' },
      { field: 'supplier_vat_id', rule: 's. 86/4(2)' },
      { field: 'customer_name', rule: 's. 86/4(3)' },
      { field: 'customer_address', rule: 's. 86/4(3)' },
      { field: 'customer_vat_id', when: 'b2b', rule: 's. 86/4(8), DG Notification on VAT No. 199 cl. 7 (buyer VAT-registered), with its head office / branch (cl. 9)' },
      { field: 'invoice_number', rule: 's. 86/4(4), book number if any' },
      { field: 'line_description', rule: 's. 86/4(5)' },
      { field: 'line_quantity', rule: 's. 86/4(5)' },
      { field: 'line_unit_price', rule: 's. 86/4(5)' },
      { field: 'tax_amount_per_rate', rule: 's. 86/4(6), shown separately from the value' },
      { field: 'issue_date', rule: 's. 86/4(7)' },
      { field: 'tax_in_local_currency', rule: 's. 86/4 last paragraph: Thai baht' },
    ],
    numbering: { gapless: true, multipleSeries: true },
    language: {
      default: 'th',
      // s. 86/4 last paragraph wants Thai; DG Notification No. 92 cl. 2
      // deems English approved, as long as the amounts are in baht.
      required: ['th', 'en'],
      note: 'Thai, or English (DG Notification on VAT No. 92), in Thai baht. Another language or currency needs the Director-General’s approval, and then the exchange rate must be printed (DG Notification No. 39 cl. 5).',
    },
    homeCurrencyTaxRequired: true,
    retentionYears: 5,
    source: S86,
  },
  // e-Tax Invoice & e-Receipt is voluntary; there is no mandate to record.
  einvoicing: [],
  payments: {
    iban: false,
    validateDomesticAccount: isValidThBankAccount,
    qr: ['promptpay'],
    reference: 'free_text',
    localMethods: ['promptpay', 'bank_transfer'],
  },
  registry: {
    name: 'Department of Business Development – DBD DataWarehouse+',
    url: 'https://datawarehouse.dbd.go.th/',
  },
  holidays: thHolidays,
  deadlines: thDeadlines,
  supportLevel: 'pack',
  verifiedAt: '2026-12-07',
  caveats: [
    'The 7 % VAT rate (6.3 % VAT plus local tax) runs only to 2027-09-30 under Royal Decree No. 807 (in force 2026-10-01); without a new decree the statutory 10 % applies from 2027-10-01. The contract cannot express an end date, so the rate set has none. The decree states 6.3 %; the 7 % total is the usual reading with the 1/9 local tax.',
    'The 1999-04-01 start of the 7 % rate set is from memory of the 1999 royal decree and was not checked against the Royal Gazette.',
    'Head office / branch (DG Notification No. 199): the seller sets it in the company settings, a VAT-registered buyer on the contact. A buyer without one prints no branch line, which is right for a buyer that is not VAT-registered only.',
    'The 13-digit tax ID check digit (weights 13..2, (11 - sum mod 11) mod 10) has no official RD or DOPA source; it is the widely used public algorithm.',
    'Thai invoices must be in baht. An invoice in another currency without DG approval is not a valid tax invoice; Billanta prints the VAT in THB when an exchange rate is set, but does not stop a foreign-currency invoice.',
    'Retention: 5 years from the return or report (s. 87/3); 2 more years after closing the business; the DG may require up to 7.',
    'e-Tax Invoice & e-Receipt (ETDA XML standard, or e-Tax Invoice by Email for small issuers) is voluntary; no mandate was found as of the verification date.',
    'The 8-day e-filing extension (P.P.30 by the 23rd) is official for returns due up to 2027-01-31 (MoF Notification No. 7); no renewal was found, so later 23rd dates carry no source and are not shown. Deadlines are the statutory days, not moved off weekends or holidays.',
    'Holidays are official only for 2026 and 2027 (Bank of Thailand). Other years return the solar-calendar dates only, without the Buddhist lunar holidays, substitutes or cabinet bridge days.',
    'Domestic bank account validation checks the 10- or 12-digit shape only.',
    'PromptPay QR follows the BOT Thai QR Payment standard (EMVCo merchant-presented). A juristic person can register its tax ID as the PromptPay proxy, so the tax ID can feed the QR.',
    'Corporate income tax (P.N.D.50, 150 days after the fiscal year end) and withholding tax forms are not in the deadline list.',
  ],
  sources: [S86, DG_199, DG_92, ORDER_86_2542, REVENUE_CODE, VAT_DECREE_807, THRESHOLD_432, S83, EFILING_MOF_7, BOT_HOLIDAYS, ETAX, EFILING_EXTENSION],
};
