import { describe, expect, it } from 'vitest';
import type { AccountingDoc } from '../accounting-xml.js';
import {
  DatevError,
  datevBuchungsstapel,
  datevDocumentField,
  datevFileName,
  encodeCp1252,
  type DatevInput,
  type DatevOptions,
} from '../datev.js';

const period = { from: new Date(2026, 2, 1), to: new Date(2026, 3, 1) };
const options: DatevOptions = {
  chart: 'SKR03',
  consultantNumber: 29098,
  clientNumber: 55003,
  smallBusiness: false,
  createdAt: new Date(2026, 3, 2, 14, 5, 6, 789),
};

function doc(over: Partial<AccountingDoc['invoice']> = {}, contact: Partial<NonNullable<AccountingDoc['contact']>> = {}, byRate = [{ vatRatePercent: 19, totalWithoutVat: 1000, vatAmount: 190 }]): AccountingDoc {
  return {
    invoice: {
      invoiceNumber: 'FV 2026.001',
      documentType: 'invoice',
      variableSymbol: null,
      constantSymbol: null,
      specificSymbol: null,
      issueDate: new Date(2026, 2, 15),
      taxableSupplyDate: null,
      dueDate: null,
      paymentMethod: 'bank_transfer',
      noteBelow: null,
      internalNote: null,
      currency: 'EUR',
      exchangeRate: null,
      reverseCharge: false,
      ...over,
    },
    contact: {
      legalName: 'Müller GmbH',
      addressStreet: null,
      addressCity: null,
      addressPostalCode: null,
      addressCountry: 'DE',
      ico: null,
      dic: null,
      ...contact,
    },
    lineItems: [],
    totals: { byRate, totalWithVat: byRate.reduce((s, b) => s + b.totalWithoutVat + b.vatAmount, 0) },
  };
}

const expense = (over: Partial<DatevInput['expenses'][number]> = {}): DatevInput['expenses'][number] => ({
  id: 'e1',
  documentNumber: 'ER-77',
  variableSymbol: null,
  expenseDate: new Date(2026, 2, 20),
  dueDate: null,
  description: 'Hosting',
  supplierNameRaw: 'Hetzner',
  supplierIco: null,
  note: null,
  vatRate: '19',
  amount: '119.00',
  currency: 'EUR',
  reverseCharge: false,
  ...over,
});

const build = (input: Partial<DatevInput>, o: Partial<DatevOptions> = {}) =>
  datevBuchungsstapel({ period, invoices: [], expenses: [], ...input }, { ...options, ...o }).split('\r\n');

/** A booking line: the first 14 fields, then field 40 if given, padded to 125 fields. */
const line = (first14: string, field40?: string) =>
  field40 === undefined ? first14 + ';'.repeat(111) : first14 + ';'.repeat(26) + field40 + ';'.repeat(85);

describe('DATEV Buchungsstapel', () => {
  it('writes the EXTF header with consultant, client, fiscal year, period and chart', () => {
    expect(build({})[0]).toBe(
      '"EXTF";700;21;"Buchungsstapel";13;20260402140506789;;"RE";"Billanta";"";29098;55003;20260101;4;20260301;20260331;"Billanta";"";1;0;0;"EUR";;"";;;"03";;;"";""',
    );
  });

  it('marks SKR04 and a fiscal year that starts in July', () => {
    const header = build({}, { chart: 'SKR04', fiscalYearStartMonth: 7 })[0]!.split(';');
    expect(header[12]).toBe('20250701');
    expect(header[26]).toBe('"04"');
  });

  it('has the 125 column headings of DATEV format version 13', () => {
    const headings = build({})[1]!.split(';');
    expect(headings).toHaveLength(125);
    expect(headings.slice(0, 9)).toEqual([
      'Umsatz (ohne Soll/Haben-Kz)', 'Soll/Haben-Kennzeichen', 'WKZ Umsatz', 'Kurs', 'Basis-Umsatz', 'WKZ Basis-Umsatz',
      'Konto', 'Gegenkonto (ohne BU-Schlüssel)', 'BU-Schlüssel',
    ]);
    expect(headings[124]).toBe('Abw. Skontokonto');
  });

  it('books a 19 % sale gross on the debtor against 8200 with key 101', () => {
    expect(build({ invoices: [doc()] })[2]).toBe(line('1190,00;"S";;;;;10000;8200;"101";1503;"FV2026001";;;"Müller GmbH"'));
  });

  it('uses 4200 under SKR04 and key 102 for 7 %', () => {
    const rows = build({ invoices: [doc({}, {}, [{ vatRatePercent: 7, totalWithoutVat: 100, vatAmount: 7 }])] }, { chart: 'SKR04' });
    expect(rows[2]).toBe(line('107,00;"S";;;;;10000;4200;"102";1503;"FV2026001";;;"Müller GmbH"'));
  });

  it('credits the debtor for a credit note', () => {
    const rows = build({ invoices: [doc({ documentType: 'credit_note' }, {}, [{ vatRatePercent: 19, totalWithoutVat: -100, vatAmount: -19 }])] });
    expect(rows[2]!.startsWith('119,00;"H";;;;;10000;8200;"101";')).toBe(true);
  });

  it('gives an EU business service key 270 with the buyer VAT ID', () => {
    const rows = build({
      invoices: [doc({ reverseCharge: true }, { legalName: 'Wien GmbH', addressCountry: 'AT', dic: 'U12345678' }, [{ vatRatePercent: 0, totalWithoutVat: 500, vatAmount: 0 }])],
    });
    expect(rows[2]).toBe(line('500,00;"S";;;;;10000;8200;"270";1503;"FV2026001";;;"Wien GmbH"', '"ATU12345678"'));
  });

  it('keys domestic reverse charge 202, a third country 191 and a Kleinunternehmer 185', () => {
    const zero = [{ vatRatePercent: 0, totalWithoutVat: 100, vatAmount: 0 }];
    const key = (d: AccountingDoc, small = false) => build({ invoices: [d] }, { smallBusiness: small })[2]!.split(';')[8];
    expect(key(doc({ reverseCharge: true }, {}, zero))).toBe('"202"');
    expect(key(doc({}, { addressCountry: 'US' }, zero))).toBe('"191"');
    expect(key(doc({}, {}, zero), true)).toBe('"185"');
    expect(key(doc({}, {}, zero))).toBe('""');
  });

  it('skips proformas and converts a foreign currency at the stored rate', () => {
    const rows = build({
      invoices: [
        doc({ documentType: 'proforma' }),
        doc({ currency: 'USD', exchangeRate: '0.9' }, {}, [{ vatRatePercent: 19, totalWithoutVat: 100, vatAmount: 19 }]),
      ],
    });
    expect(rows).toHaveLength(4);
    expect(rows[2]!.startsWith('107,10;"S";')).toBe(true);
  });

  it('refuses a foreign-currency document without a rate', () => {
    expect(() => build({ invoices: [doc({ currency: 'USD' })] })).toThrowError(new DatevError('missing_exchange_rate', 'FV 2026.001'));
  });

  it('books an expense on the creditor against 4900 with input VAT key 401', () => {
    expect(build({ expenses: [expense()] })[2]).toBe(line('119,00;"H";;;;;70000;4900;"401";2003;"ER-77";;;"Hetzner"'));
  });

  it('debits the creditor for a refunded expense', () => {
    expect(build({ expenses: [expense({ amount: '-23.80' })] })[2]!.startsWith('23,80;"S";;;;;70000;4900;"401";')).toBe(true);
  });

  it('keys reverse-charge purchases by the supplier VAT ID', () => {
    const key = (e: DatevInput['expenses'][number]) => build({ expenses: [e] })[2]!.split(';')[8];
    expect(key(expense({ reverseCharge: true, supplierDic: 'IE6388047V' }))).toBe('"506"');
    expect(key(expense({ reverseCharge: true, supplierDic: 'IE6388047V', vatRate: '7' }))).toBe('"507"');
    expect(key(expense({ reverseCharge: true, supplierDic: 'GB123456789' }))).toBe('"511"');
    expect(key(expense({ reverseCharge: true }))).toBe('"501"');
    expect(key(expense({ vatRate: '7' }))).toBe('"402"');
    expect(build({ expenses: [expense()] }, { smallBusiness: true })[2]!.split(';')[8]).toBe('""');
  });

  it('refuses a period across two fiscal years and bad consultant or client numbers', () => {
    const long = { from: new Date(2025, 11, 1), to: new Date(2026, 1, 1) };
    expect(() => datevBuchungsstapel({ period: long, invoices: [], expenses: [] }, options)).toThrowError(new DatevError('period_spans_fiscal_years'));
    expect(() => build({}, { consultantNumber: 1000 })).toThrowError(new DatevError('datev_bad_consultant'));
    expect(() => build({}, { clientNumber: 100_000 })).toThrowError(new DatevError('datev_bad_client'));
  });

  it('cleans the document number and the booking text', () => {
    expect(datevDocumentField('2026/Nr. 5, ä')).toBe('2026/Nr5');
    const rows = build({ invoices: [doc({}, { legalName: 'Say "Hi"\nGmbH' })] });
    expect(rows[2]!.split(';')[13]).toBe('"Say ""Hi"" GmbH"');
    expect(datevFileName('2026-03')).toBe('EXTF_Buchungsstapel_2026-03.csv');
  });
});

describe('encodeCp1252', () => {
  it('writes Latin-1 and the 0x80–0x9F block as single bytes', () => {
    expect([...encodeCp1252('Aü€–')]).toEqual([0x41, 0xfc, 0x80, 0x96]);
  });

  it('drops the accent of a letter outside Windows-1252', () => {
    expect([...encodeCp1252('č✓')]).toEqual([0x63, 0x3f]);
  });
});
