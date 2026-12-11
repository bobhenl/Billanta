import { describe, expect, it } from 'vitest';
import type { AccountingDoc } from '../accounting-xml.js';
import { EBOEKHOUDEN_COLUMNS, EboekhoudenError, eboekhoudenRows, type EboekhoudenInput } from '../eboekhouden.js';

function doc(over: Partial<AccountingDoc['invoice']> = {}, contact: Partial<NonNullable<AccountingDoc['contact']>> = {}, byRate = [{ vatRatePercent: 21, totalWithoutVat: 100, vatAmount: 21 }]): AccountingDoc {
  return {
    invoice: {
      invoiceNumber: '2026-014',
      documentType: 'invoice',
      variableSymbol: null,
      constantSymbol: null,
      specificSymbol: null,
      issueDate: new Date(2026, 2, 5),
      taxableSupplyDate: null,
      dueDate: new Date(2026, 3, 4),
      paymentMethod: 'bank_transfer',
      noteBelow: null,
      internalNote: null,
      currency: 'EUR',
      exchangeRate: null,
      reverseCharge: false,
      ...over,
    },
    contact: {
      legalName: 'Jansen B.V.',
      addressStreet: null,
      addressCity: null,
      addressPostalCode: null,
      addressCountry: 'NL',
      ico: null,
      dic: null,
      ...contact,
    },
    lineItems: [],
    totals: { byRate, totalWithVat: 0 },
  };
}

const expense = (over: Partial<EboekhoudenInput['expenses'][number]> = {}): EboekhoudenInput['expenses'][number] => ({
  id: 'e1',
  documentNumber: 'INK-9',
  variableSymbol: null,
  expenseDate: new Date(2026, 2, 10),
  dueDate: null,
  description: 'Kantoorartikelen',
  supplierNameRaw: 'Bol',
  supplierIco: null,
  note: null,
  vatRate: '21',
  amount: '121.00',
  currency: 'EUR',
  reverseCharge: false,
  ...over,
});

const rows = (input: Partial<EboekhoudenInput>) => eboekhoudenRows({ invoices: [], expenses: [], smallBusiness: false, ...input });
const code = (input: Partial<EboekhoudenInput>) => rows(input)[1]![6];

describe('e-Boekhouden mutaties', () => {
  it('starts with the column headings of the sample file', () => {
    expect(rows({})).toEqual([[...EBOEKHOUDEN_COLUMNS]]);
    expect(EBOEKHOUDEN_COLUMNS[0]).toBe('Datum');
    expect(EBOEKHOUDEN_COLUMNS[12]).toBe('Betalingstermijn');
  });

  it('writes a sent invoice against 1300/8000 with HOOG_VERK_21', () => {
    expect(rows({ invoices: [doc()] })[1]).toEqual([
      '5-3-2026', 'Factuur verstuurd', 1300, 'Jansen B.V.', '2026-014', 100, 'HOOG_VERK_21', 21, 121, 8000, '', '2026-014', 30,
    ]);
  });

  it('writes a received invoice against 1700/7000, splitting the gross', () => {
    expect(rows({ expenses: [expense()] })[1]).toEqual([
      '10-3-2026', 'Factuur ontvangen', 1700, 'Bol – Kantoorartikelen', 'INK-9', 100, 'HOOG_INK_21', 21, 121, 7000, '', 'INK-9', '',
    ]);
  });

  it('picks the sales code by rate and reverse charge', () => {
    expect(code({ invoices: [doc({}, {}, [{ vatRatePercent: 9, totalWithoutVat: 100, vatAmount: 9 }])] })).toBe('LAAG_VERK_9');
    const zero = [{ vatRatePercent: 0, totalWithoutVat: 100, vatAmount: 0 }];
    expect(code({ invoices: [doc({ reverseCharge: true }, {}, zero)] })).toBe('VERL_VERK');
    expect(code({ invoices: [doc({ reverseCharge: true }, { addressCountry: 'BE', dic: 'BE0123456789' }, zero)] })).toBe('BI_EU_VERK_D');
    expect(code({ invoices: [doc({}, { addressCountry: 'US' }, zero)] })).toBe('BU_EU_VERK');
    expect(code({ invoices: [doc()], smallBusiness: true })).toBe('GEEN');
  });

  it('picks the purchase code by supplier and keeps a reverse-charge amount as net', () => {
    expect(code({ expenses: [expense({ vatRate: '9', amount: '109' })] })).toBe('LAAG_INK_9');
    expect(code({ expenses: [expense({ reverseCharge: true, supplierDic: 'IE6388047V' })] })).toBe('BI_EU_INK');
    expect(code({ expenses: [expense({ reverseCharge: true, supplierDic: 'US12345' })] })).toBe('BU_EU_INK');
    const verlegd = rows({ expenses: [expense({ reverseCharge: true, amount: '500' })] })[1]!;
    expect(verlegd.slice(5, 9)).toEqual([500, 'VERL_INK', 0, 500]);
  });

  it('skips proformas, converts at the stored rate and refuses a missing rate', () => {
    const out = rows({ invoices: [doc({ documentType: 'proforma' }), doc({ currency: 'USD', exchangeRate: '0.5' })] });
    expect(out).toHaveLength(2);
    expect(out[1]!.slice(5, 9)).toEqual([50, 'HOOG_VERK_21', 10.5, 60.5]);
    expect(() => rows({ invoices: [doc({ currency: 'USD' })] })).toThrowError(new EboekhoudenError('missing_exchange_rate', '2026-014'));
  });

  it('keeps a credit note negative', () => {
    const out = rows({ invoices: [doc({ documentType: 'credit_note' }, {}, [{ vatRatePercent: 21, totalWithoutVat: -100, vatAmount: -21 }])] });
    expect(out[1]!.slice(5, 9)).toEqual([-100, 'HOOG_VERK_21', -21, -121]);
  });
});
