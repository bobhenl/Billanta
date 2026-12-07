import type { CountryPack, CountryTaxDeadline } from '../types.js';
import { cyHolidays } from './holidays.js';
import { isValidTic, normalizeTic } from './tic.js';

const VAT_LAW = {
  title: 'Ο περί Φόρου Προστιθέμενης Αξίας Νόμος 95(I)/2000',
  url: 'https://www.mof.gov.cy/mof/tax/taxdep.nsf/page1b_en/page1b_en?opendocument',
};
const VAT_RATES = { title: 'Tax Department – VAT rates', url: 'https://www.mof.gov.cy/mof/tax/taxdep.nsf/page1b_en/page1b_en?opendocument' };
const REGISTRATION = { title: 'Tax Department – VAT registration', url: 'https://www.mof.gov.cy/mof/tax/taxdep.nsf/All/AC9AA4A98D8E1470C2257B7A00250D4F' };
const TAX_FOR_ALL = { title: 'Tax For All (TFA) portal', url: 'https://taxforall.mof.gov.cy/' };
const B2G = { title: 'Treasury of the Republic – e-invoicing in public procurement (Directive 2014/55/EU)', url: 'https://www.treasury.gov.cy/' };
const REGISTRY = { title: 'Department of Registrar of Companies and Intellectual Property', url: 'https://efiling.drcor.mcit.gov.cy/' };

const DEADLINES = { title: 'Tax Department – Προθεσμίες (deadlines)', url: 'https://www.gov.cy/mof-tax/prothesmies/' };
const CHECKED = '2026-12-06';
const cite = { source: DEADLINES, checked: CHECKED };

const pad = (n: number) => String(n).padStart(2, '0');

/** Moves a date off weekends and public holidays, as the Tax Department's deadline table does for VAT returns. */
function nextWorkingDay(year: number, month: number, day: number): string {
  const d = new Date(Date.UTC(year, month - 1, day));
  const off = new Set([...cyHolidays(year), ...cyHolidays(year + 1)]);
  for (;;) {
    const iso = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6 && !off.has(iso)) return iso;
    d.setUTCDate(d.getUTCDate() + 1);
  }
}

/**
 * From the Tax Department deadline table:
 * - VAT return and payment: the 10th of the second month after the quarter
 *   (VAT Law art. 23), moved to the next working day. Quarters assigned at
 *   registration can be staggered; these dates fit calendar quarters.
 * - VIES recapitulative statement: the 15th of the following month, not moved.
 * - Provisional income tax: 31 July and 31 December.
 */
function cyDeadlines(year: number): CountryTaxDeadline[] {
  const quarters: Array<[number, string]> = [
    [2, 'Q4 of the previous year'],
    [5, 'Q1'],
    [8, 'Q2'],
    [11, 'Q3'],
  ];
  const out: CountryTaxDeadline[] = quarters.map(([m, period]) => ({
    date: nextWorkingDay(year, m, 10),
    kind: 'vat_return',
    title: { el: `Δήλωση ΦΠΑ και πληρωμή (${period})`, en: `VAT return and payment (${period})` },
    appliesTo: 'VAT-registered businesses on calendar quarters',
    frequency: 'quarterly',
    ...cite,
  }));
  for (let m = 1; m <= 12; m++) {
    out.push({
      date: `${year}-${pad(m)}-15`,
      kind: 'ec_sales_list',
      title: { el: 'Ανακεφαλαιωτικός πίνακας (VIES)', en: 'EC sales list (VIES)' },
      appliesTo: 'businesses with intra-EU B2B supplies (previous month)',
      audience: 'ec_sales_list',
      frequency: 'monthly',
      ...cite,
    });
  }
  for (const md of ['07-31', '12-31']) {
    out.push({
      date: `${year}-${md}`,
      kind: 'provisional_tax',
      title: { el: 'Προσωρινή φορολογία', en: 'Provisional tax instalment' },
      appliesTo: 'self-employed persons and companies with taxable income',
      audience: 'everyone',
      ...cite,
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export const CY: CountryPack = {
  code: 'CY',
  name: 'Cyprus',
  region: 'eu',
  euMember: true,
  currency: 'EUR',
  currencyMinorUnits: 2,
  timeZone: 'Asia/Nicosia',
  locales: ['el', 'en'],
  taxIds: [
    {
      kind: 'vat',
      label: { el: 'Αριθμός Εγγραφής ΦΠΑ', en: 'VAT ID' },
      example: 'CY10259033P',
      normalize: (v) => `CY${normalizeTic(v)}`,
      validate: (v) => /^CY\d{8}[A-Z]$/.test(v.replace(/\s/g, '').toUpperCase()) && isValidTic(v),
      // VAT Law, Tenth Schedule and VAT Regulations: the supplier's VAT number is on every tax invoice.
      requiredOnInvoice: true,
      source: VAT_LAW,
    },
    {
      kind: 'tax',
      label: { el: 'ΑΦΤ (Αριθμός Φορολογικής Ταυτότητας)', en: 'Tax Identification Code (TIC)' },
      example: '10259033P',
      normalize: normalizeTic,
      validate: isValidTic,
      requiredOnInvoice: false,
      source: TAX_FOR_ALL,
    },
  ],
  indirectTax: {
    kind: 'vat',
    name: { el: 'ΦΠΑ', en: 'VAT' },
    // Standard 19 % since 2014-01-13 (Law 165(I)/2013); 9 % and 5 % reduced, 0 % for listed supplies.
    rateSets: [
      {
        validFrom: '2014-01-13',
        rates: [
          { rate: 19, kind: 'standard' },
          { rate: 9, kind: 'reduced', appliesTo: 'accommodation, restaurant and catering services, passenger transport' },
          { rate: 5, kind: 'reduced', appliesTo: 'foodstuffs, medicines, books, newspapers, admission to cultural events' },
          { rate: 0, kind: 'zero', appliesTo: 'supplies listed in the Sixth Schedule' },
        ],
      },
    ],
    smallBusiness: {
      // Registration is compulsory once taxable turnover passes EUR 15,600 in 12 months (VAT Law art. 9, First Schedule).
      threshold: 15600,
      currency: 'EUR',
      invoiceNote: {
        el: 'Ο προμηθευτής δεν είναι εγγεγραμμένος στο Μητρώο ΦΠΑ.',
        en: 'The supplier is not registered for VAT in Cyprus.',
      },
      source: REGISTRATION,
    },
    reverseChargeNote: {
      crossBorder: {
        el: 'Αντίστροφη επιβάρυνση – άρθρο 196 Οδηγίας 2006/112/ΕΚ.',
        en: 'Reverse charge – Article 196 of Directive 2006/112/EC.',
      },
    },
    source: VAT_RATES,
  },
  invoice: {
    // VAT Law art. 43 and Tenth Schedule para 1, which leave the contents of a tax invoice to the VAT Regulations (Κ.Δ.Π. 314/2002).
    requirements: [
      { field: 'invoice_number', rule: 'VAT Law, Tenth Schedule / VAT Regulations (identifying number)' },
      { field: 'issue_date', rule: 'VAT Law, Tenth Schedule / VAT Regulations (date of issue)' },
      { field: 'supply_date', rule: 'VAT Law, Tenth Schedule / VAT Regulations (time of supply)' },
      { field: 'supplier_name', rule: 'VAT Law, Tenth Schedule / VAT Regulations' },
      { field: 'supplier_address', rule: 'VAT Law, Tenth Schedule / VAT Regulations' },
      { field: 'supplier_vat_id', rule: 'VAT Law, Tenth Schedule / VAT Regulations (VAT registration number)' },
      { field: 'customer_name', rule: 'VAT Law, Tenth Schedule / VAT Regulations' },
      { field: 'customer_address', rule: 'VAT Law, Tenth Schedule / VAT Regulations' },
      { field: 'customer_vat_id', when: 'cross_border', rule: 'VAT Law, Tenth Schedule / VAT Regulations (intra-EU supplies)' },
      { field: 'line_description', rule: 'VAT Law, Tenth Schedule / VAT Regulations' },
      { field: 'line_quantity', rule: 'VAT Law, Tenth Schedule / VAT Regulations' },
      { field: 'line_unit_price', rule: 'VAT Law, Tenth Schedule / VAT Regulations' },
      { field: 'tax_rate_per_line', rule: 'VAT Law, Tenth Schedule / VAT Regulations' },
      { field: 'tax_amount_per_rate', rule: 'VAT Law, Tenth Schedule / VAT Regulations (total VAT in euro)' },
      { field: 'tax_in_local_currency', rule: 'VAT Law, Tenth Schedule / VAT Regulations' },
    ],
    title: { standard: { el: 'Τιμολόγιο', en: 'Tax invoice' } },
    numbering: { gapless: true, multipleSeries: true },
    language: { note: 'Greek or English; no statutory language rule for B2B invoices.' },
    homeCurrencyTaxRequired: true,
    // VAT Law art. 46: records kept for 6 years.
    retentionYears: 6,
    source: VAT_LAW,
  },
  einvoicing: [
    {
      scope: 'b2g',
      model: 'peppol_exchange',
      from: 'in_force',
      appliesTo: 'suppliers to contracting authorities (receipt mandatory since 2019)',
      formats: ['peppol_bis', 'en16931'],
      platform: 'Peppol',
      source: B2G,
    },
  ],
  payments: {
    iban: true,
    qr: ['epc'],
    reference: 'free_text',
    localMethods: ['sepa', 'jcc'],
  },
  registry: {
    name: 'Registrar of Companies (DRCOR)',
    url: REGISTRY.url,
  },
  holidays: cyHolidays,
  deadlines: cyDeadlines,
  supportLevel: 'pack',
  verifiedAt: '2026-10-28',
  caveats: [
    'No B2B e-invoicing or real-time reporting mandate announced; Cyprus is expected to follow ViDA (domestic e-invoicing optional from 2030). Re-check yearly.',
    'A 3 % rate exists (VAT Law art. 18Β and Fifteenth Schedule, added by N.75(Ι)/2023) but its item list is not modelled.',
    'The EUR 15,600 threshold is a registration threshold, not an EU SME exemption scheme; the invoice note for unregistered suppliers is not prescribed by law.',
    'Invoice rules cite the Tenth Schedule and the VAT Regulations as a whole; the regulation number (Κ.Δ.Π. 314/2002) and paragraph numbers were not read from the official text.',
    'VAT return dates move to the next working day as in the Tax Department table; VIES and provisional tax dates are not moved. Some businesses have non-calendar quarters assigned at registration.',
    'Easter Tuesday is a public-sector and bank holiday, not a statutory day off for every employer; it is in the list because banks close.',
    'DRCOR has no public API; company lookup is manual through the e-filing portal.',
  ],
  sources: [VAT_LAW, VAT_RATES, REGISTRATION, TAX_FOR_ALL, B2G, REGISTRY],
};
