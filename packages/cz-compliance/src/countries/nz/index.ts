import { byDate, keyedDeadlines, periodEnding } from '../calendar-utils.js';
import type { KeyedCalendar, KeyedDeadline, KeyedKind } from '../calendar-utils.js';
import type { CountryPack, Source } from '../types.js';
import { NZ_GST101A } from './return-summary.js';

export { NZ_GST101A } from './return-summary.js';
import { addDays, easter, mondayised, nextBusinessDay, nthWeekday, sortedUnique, utc, withSubstitutes, ymd } from '../au/calendar.js';
import { isValidIrd, isValidNzbn, isValidNzBankAccount, normalizeIrd, normalizeNzbn } from './ids.js';

const IRD_TSI: Source = {
  title: 'Inland Revenue – Taxable supply information',
  url: 'https://www.ird.govt.nz/gst/tax-invoices-for-gst',
};
const IRD_GST_REGISTRATION: Source = { title: 'Inland Revenue – Registering for GST', url: 'https://www.ird.govt.nz/gst/registering-for-gst' };
const IRD_GST_DUE_DATES: Source = {
  title: 'Inland Revenue – GST due dates',
  url: 'https://www.ird.govt.nz/gst/filing-and-paying-gst-and-refunds',
};
const MBIE_EINVOICING: Source = {
  title: 'MBIE – E-invoicing (New Zealand Peppol Authority)',
  url: 'https://www.mbie.govt.nz/business-and-employment/business/support-for-business/e-invoicing',
};
const NZBN: Source = { title: 'New Zealand Business Number', url: 'https://www.nzbn.govt.nz/' };
const EMPLOYMENT_NZ_HOLIDAYS: Source = {
  title: 'Employment New Zealand – Public holidays and anniversary dates',
  url: 'https://www.employment.govt.nz/leave-and-holidays/public-holidays/public-holidays-and-anniversary-dates',
};

/** Te Kāhui o Matariki Public Holiday Act 2022, Schedule 1 (always a Friday). */
const MATARIKI: Readonly<Record<number, string>> = {
  2022: '06-24', 2023: '07-14', 2024: '06-28', 2025: '06-20', 2026: '07-10', 2027: '06-25',
  2028: '07-14', 2029: '07-06', 2030: '06-21', 2031: '07-11', 2032: '07-02', 2033: '06-24',
  2034: '07-07', 2035: '06-29', 2036: '07-18', 2037: '07-10', 2038: '06-25', 2039: '07-15',
  2040: '07-06', 2041: '07-19', 2042: '07-11', 2043: '07-03', 2044: '06-24', 2045: '07-07',
  2046: '06-29', 2047: '07-19', 2048: '07-03', 2049: '06-25', 2050: '07-15', 2051: '06-30',
  2052: '06-21',
};

/**
 * National public holidays (Holidays Act 2003, s 44). Waitangi Day and Anzac
 * Day are "Mondayised" since 2014; Christmas, Boxing Day and 1–2 January get
 * substitutes. Both the day itself and the substitute are listed, so working
 * day checks are right either way. Regional anniversary days are left out.
 */
export function nzHolidays(year: number): string[] {
  const e = easter(year);
  const matariki = MATARIKI[year];
  return sortedUnique([
    ...withSubstitutes([utc(year, 1, 1), utc(year, 1, 2)]),
    ...mondayised(utc(year, 2, 6)),
    addDays(e, -2),
    addDays(e, 1),
    ...mondayised(utc(year, 4, 25)),
    nthWeekday(year, 6, 1, 1),
    ...(matariki ? [new Date(`${year}-${matariki}T00:00:00Z`)] : []),
    nthWeekday(year, 10, 1, 4),
    ...withSubstitutes([utc(year, 12, 25), utc(year, 12, 26)]),
  ]);
}

const CHECKED = '2026-12-06';
const IRD_PROVISIONAL: Source = {
  title: 'Inland Revenue – Payment dates for provisional tax',
  url: 'https://www.ird.govt.nz/income-tax/provisional-tax/paying-your-provisional-tax/payment-dates-for-provisional-tax',
};
const IRD_KEY_DATES: Source = { title: 'Inland Revenue – Key dates', url: 'https://www.ird.govt.nz/index/key-dates' };
const IRD_IR289: Source = {
  title: 'Inland Revenue – Provisional tax (IR289): returns are due 7 July',
  url: 'https://www.ird.govt.nz/-/media/project/ir/home/documents/forms-and-guides/ir200---ir299/ir289/ir289.pdf',
};

const GST_FREQUENCIES = [
  { key: 'nz.gst_two_monthly', months: 2, ends: [1, 3, 5, 7, 9, 11], shown: 'tax_registered', label: 'two-monthly GST filers with periods ending in odd months (January, March …)' },
  { key: 'nz.gst_two_monthly_even', months: 2, ends: [2, 4, 6, 8, 10, 12], shown: 'opt_in', label: 'two-monthly GST filers with periods ending in even months (February, April …)' },
  { key: 'nz.gst_monthly', months: 1, ends: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], shown: 'opt_in', label: 'monthly GST filers' },
  { key: 'nz.gst_six_monthly', months: 6, ends: [3, 9], shown: 'opt_in', label: 'six-monthly GST filers with periods ending 31 March and 30 September' },
] as const;

export const NZ_TAX_CALENDAR_KINDS: readonly KeyedKind[] = [
  ...GST_FREQUENCIES.map(
    (f): KeyedKind => ({
      key: f.key,
      title: { en: f.months === 1 ? 'GST return and payment (monthly)' : f.months === 6 ? 'GST return and payment (six-monthly)' : 'GST return and payment' },
      appliesTo: { en: f.label },
      shownByDefault: f.shown,
      taxRegisteredOnly: true,
      source: IRD_GST_DUE_DATES,
      checked: CHECKED,
    }),
  ),
  {
    key: 'nz.provisional_tax',
    title: { en: 'Provisional tax instalment (standard option)' },
    appliesTo: { en: 'people with residual income tax over NZD 5,000 and a 31 March balance date; six-monthly GST filers pay only on 28 October and 7 May' },
    shownByDefault: 'all',
    source: IRD_PROVISIONAL,
    checked: CHECKED,
  },
  {
    key: 'nz.income_tax_return',
    title: { en: 'Individual income tax return (IR3)' },
    appliesTo: { en: 'self-employed people without a tax agent, 31 March balance date' },
    shownByDefault: 'all',
    source: IRD_IR289,
    checked: CHECKED,
  },
  {
    key: 'nz.terminal_tax',
    title: { en: 'Terminal tax (end-of-year income tax)' },
    appliesTo: { en: 'taxpayers without a tax agent, 31 March balance date' },
    shownByDefault: 'all',
    source: IRD_KEY_DATES,
    checked: CHECKED,
  },
];

/**
 * GST due date for a period ending in `month` of `year`: the 28th of the
 * next month, except a period ending in November (15 January) and in March
 * (7 May), moved to the next working day (Goods and Services Tax Act 1985,
 * s 16; Tax Administration Act 1994, s 3 "working day").
 */
function gstDue(year: number, month: number, holidays: ReadonlySet<string>): string {
  const raw = month === 11 ? utc(year + 1, 1, 15) : month === 3 ? utc(year, 5, 7) : utc(year, month + 1, 28);
  return ymd(nextBusinessDay(raw, holidays));
}

/** The income year 1 April – 31 March ending in `endYear`. */
const incomeYear = (endYear: number) => ({ from: `${endYear - 1}-04-01`, to: `${endYear}-03-31` });

/**
 * Deadlines in `year`: GST per filing frequency, provisional tax (standard
 * option, 31 March balance date: 28 August, 15 January, 7 May), the IR3 return
 * by 7 July and terminal tax by 7 February, all moved to the next working day.
 */
export function nzDeadlines(year: number): KeyedDeadline[] {
  const holidays = new Set([...nzHolidays(year - 1), ...nzHolidays(year), ...nzHolidays(year + 1)]);
  const out: KeyedDeadline[] = [];
  for (const f of GST_FREQUENCIES) {
    for (const y of [year - 1, year]) {
      for (const m of f.ends) {
        const date = gstDue(y, m, holidays);
        if (date.startsWith(`${year}-`)) out.push({ key: f.key, date, period: periodEnding(y, m, f.months) });
      }
    }
  }
  const due = (m: number, d: number) => ymd(nextBusinessDay(utc(year, m, d), holidays));
  out.push(
    { key: 'nz.provisional_tax', date: due(1, 15), period: incomeYear(year) },
    { key: 'nz.provisional_tax', date: due(5, 7), period: incomeYear(year) },
    { key: 'nz.provisional_tax', date: due(8, 28), period: incomeYear(year + 1) },
    { key: 'nz.income_tax_return', date: due(7, 7), period: incomeYear(year) },
    { key: 'nz.terminal_tax', date: due(2, 7), period: incomeYear(year - 1) },
  );
  return out.sort(byDate);
}

export const NZ_TAX_CALENDAR: KeyedCalendar = { kinds: NZ_TAX_CALENDAR_KINDS, deadlines: nzDeadlines };

export const NZ: CountryPack = {
  code: 'NZ',
  name: 'New Zealand',
  region: 'apac',
  euMember: false,
  currency: 'NZD',
  currencyMinorUnits: 2,
  // Cash is rounded to 10 cents (5 cent coins withdrawn in 2006); electronic payments stay exact.
  cashRounding: 0.1,
  timeZone: 'Pacific/Auckland',
  locales: ['en-NZ', 'en'],
  taxIds: [
    {
      kind: 'vat',
      label: { en: 'GST number', mi: 'Nama GST' },
      // The example from Inland Revenue's RWT/NRWT specification.
      example: '49-091-850',
      normalize: normalizeIrd,
      validate: isValidIrd,
      // GST Act 1985 s 19F: the supplier's GST registration number on taxable supply information over NZD 200.
      requiredOnInvoice: true,
      source: IRD_TSI,
    },
    {
      kind: 'company',
      label: { en: 'NZBN' },
      // A synthetic number with a valid GS1 check digit, not a real business.
      example: '9429041234563',
      normalize: normalizeNzbn,
      validate: isValidNzbn,
      requiredOnInvoice: false,
      source: NZBN,
    },
  ],
  indirectTax: {
    kind: 'gst',
    name: { en: 'GST', mi: 'Tāke Hokohoko' },
    // GST Act 1985 s 8: 10 % from 1 October 1986, 12.5 % from 1 July 1989, 15 % from 1 October 2010.
    rateSets: [
      { validFrom: '1986-10-01', rates: [{ rate: 10, kind: 'standard' }, { rate: 0, kind: 'zero', appliesTo: 'exports, going concerns, land between registered persons' }] },
      { validFrom: '1989-07-01', rates: [{ rate: 12.5, kind: 'standard' }, { rate: 0, kind: 'zero', appliesTo: 'exports, going concerns, land between registered persons' }] },
      { validFrom: '2010-10-01', rates: [{ rate: 15, kind: 'standard' }, { rate: 0, kind: 'zero', appliesTo: 'exports, going concerns, land between registered persons' }] },
    ],
    // GST Act 1985 s 51: registration required above NZD 60,000 in 12 months.
    registrationThreshold: { amount: 60_000, currency: 'NZD' },
    reverseChargeNote: {
      crossBorder: { en: 'Imported services: a registered recipient making less than 95 % taxable supplies accounts for GST under the reverse charge (GST Act 1985 s 8(4B)).' },
    },
    source: IRD_GST_REGISTRATION,
  },
  invoice: {
    // Since 1 April 2023 "taxable supply information" replaced tax invoices; no title is prescribed. `title` stays unset.
    requirements: [
      { field: 'supplier_name', rule: 'GST Act 1985 s 19F' },
      { field: 'issue_date', rule: 'GST Act 1985 s 19F' },
      { field: 'line_description', rule: 'GST Act 1985 s 19F' },
      { field: 'total_with_tax', rule: 'GST Act 1985 s 19F' },
      { field: 'supplier_vat_id', when: 'tax_registered', rule: 'GST Act 1985 s 19F – over NZD 200' },
      { field: 'tax_amount_per_rate', when: 'tax_registered', rule: 'GST Act 1985 s 19F – GST amount or a statement that the price includes GST, over NZD 200' },
      { field: 'customer_name', when: 'above_simplified_threshold', rule: 'GST Act 1985 s 19F – over NZD 1,000: name plus one identifier (address, phone, email, NZBN…)' },
      { field: 'customer_address', when: 'above_simplified_threshold', rule: 'GST Act 1985 s 19F – one identifier besides the name' },
    ],
    // s 19F: buyer details for supplies over NZD 1,000.
    simplifiedThreshold: { amount: 1_000, currency: 'NZD' },
    numbering: { gapless: false, multipleSeries: true },
    homeCurrencyTaxRequired: false,
    // Tax Administration Act 1994 s 22: seven years.
    retentionYears: 7,
    source: IRD_TSI,
  },
  einvoicing: [
    {
      scope: 'b2g',
      model: 'peppol_exchange',
      from: '2026-01-01',
      appliesTo: 'Government agencies with more than 2,000 domestic invoices a year must send and receive Peppol e-invoices (Government Procurement Rules, rule 44)',
      formats: ['peppol_pint_anz'],
      platform: 'Peppol',
      source: MBIE_EINVOICING,
    },
    {
      scope: 'b2g',
      model: 'peppol_exchange',
      from: '2027-01-01',
      appliesTo: 'Suppliers to in-scope agencies with annual revenue over NZD 33 million in each of the two previous periods',
      formats: ['peppol_pint_anz'],
      platform: 'Peppol',
      source: MBIE_EINVOICING,
    },
  ],
  payments: {
    iban: false,
    validateDomesticAccount: isValidNzBankAccount,
    reference: 'free_text',
    localMethods: ['bank_transfer', 'card'],
  },
  registry: {
    name: 'New Zealand Business Number register / Companies Office',
    url: 'https://www.nzbn.govt.nz/',
    api: {
      url: 'https://api.business.govt.nz/',
      auth: 'api_key',
      notes: 'NZBN API on the MBIE API portal; free subscription key. GST registration status is not public.',
    },
  },
  holidays: nzHolidays,
  deadlines: (year) => keyedDeadlines(NZ_TAX_CALENDAR, year),
  returnSummary: NZ_GST101A,
  defaults: {
    // The standard income year runs 1 April – 31 March (31 March balance date).
    fiscalYearStart: '04-01',
    // No statutory default term; a product default the company can change.
    paymentTermsDays: 20,
    documentLocale: 'en-NZ',
  },
  supportLevel: 'pack',
  verifiedAt: '2026-10-28',
  caveats: [
    'No document title is required since 1 April 2023; showing "Tax invoice" is still allowed and common. Supplies of NZD 200 or less need no taxable supply information.',
    'The contract has one simplified threshold; NZ has two tiers (NZD 200 and NZD 1,000). The NZD 200 tier is folded into "tax_registered".',
    'Over NZD 1,000 the buyer\'s name plus any one identifier is needed; customer_address stands in for "one of address, phone, email, NZBN, trading name or website".',
    'homeCurrencyTaxRequired is false: no rule found that the GST amount on taxable supply information must be in NZD – needs a NZ accountant to confirm.',
    'Regional anniversary days (Wellington, Auckland, Canterbury…) are not covered.',
    'Matariki dates are fixed by statute only until 2052; later years return no Matariki.',
    'GST deadlines assume periods ending on a month end; balance dates other than 31 March shift the 7 May exception and the provisional tax dates. Estimation and ratio provisional tax options are not listed. Taxpayers with a tax agent get later IR3 and terminal tax dates.',
    'B2B Peppol is voluntary; not modelled as a mandate. GST registration numbers are not publicly searchable.',
    'Bank account check is format only (Payments NZ bank-specific modulus rules not implemented).',
  ],
  sources: [IRD_TSI, IRD_GST_REGISTRATION, IRD_GST_DUE_DATES, MBIE_EINVOICING, NZBN, EMPLOYMENT_NZ_HOLIDAYS],
};
