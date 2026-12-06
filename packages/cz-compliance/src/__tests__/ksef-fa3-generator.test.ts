import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { describe, expect, it } from 'vitest';
import type { IsdocInvoiceInput } from '../isdoc-generator.js';
import {
  generateKsefFa3Xml,
  KSEF_FA3_NAMESPACE,
  KSEF_SMALL_BUSINESS_BASIS,
  KsefFa3Error,
  type KsefFa3Options
} from '../ksef-fa3-generator.js';

// Fictitious companies; the NIPs only have valid check digits.
const SELLER_NIP = '1112223332';
const BUYER_NIP = '3216549870';

function invoice(overrides: Partial<IsdocInvoiceInput> = {}): IsdocInvoiceInput {
  return {
    invoiceNumber: 'FV/2026/12/007',
    issueDate: '2026-12-04',
    dueDate: '2026-12-18',
    taxableSupplyDate: '2026-11-30',
    currency: 'PLN',
    supplier: {
      legalName: 'Przykładowa Pracownia Sp. z o.o.',
      dic: `PL${SELLER_NIP}`,
      isVatPayer: true,
      address: { street: 'ul. Zmyślona', houseNumber: '12', city: 'Toruń', postalCode: '87-100', countryCode: 'PL' },
      email: 'faktury@pracownia.example'
    },
    customer: {
      legalName: 'Wymyślony Klient & Syn S.A.',
      dic: BUYER_NIP,
      address: { street: 'ul. Nieistniejąca', houseNumber: '3/5', city: 'Kielce', postalCode: '25-001', countryCode: 'PL' }
    },
    lineItems: [
      { description: 'Projekt graficzny', quantity: 3, unit: 'godz.', unitPriceWithoutVat: 150, vatRate: 'base', vatRatePercent: 23 },
      { description: 'Książka', quantity: 2, unit: 'szt.', unitPriceWithoutVat: 40.5, vatRate: 'reduced', vatRatePercent: 5 },
      { description: 'Usługa gastronomiczna', quantity: 1, unitPriceWithoutVat: 99.99, vatRate: 'reduced2', vatRatePercent: 8 }
    ],
    totals: { totalWithoutVat: 0, totalVat: 0, totalWithVat: 0, vatRecapitulation: [] },
    bankAccount: { iban: 'PL61 1090 1014 0000 0712 1981 2874', bic: 'WBKPPLPP', bankName: 'Bank Przykładowy' },
    ...overrides
  };
}

const CREATED = new Date('2026-12-04T10:15:30.123Z');
const generate = (input: IsdocInvoiceInput = invoice(), options: Partial<KsefFa3Options> = {}) =>
  generateKsefFa3Xml(input, { createdAt: CREATED, ...options });

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  parseTagValue: false,
  isArray: (name) => name === 'FaWiersz'
});
const parse = (xml: string) => parser.parse(xml).Faktura;

function errorCode(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    return e instanceof KsefFa3Error ? e.code : `unexpected: ${String(e)}`;
  }
  return undefined;
}

describe('generateKsefFa3Xml', () => {
  it('writes the FA (3) header', () => {
    const xml = generate();
    expect(XMLValidator.validate(xml)).toBe(true);
    const doc = parse(xml);
    expect(doc['@xmlns']).toBe(KSEF_FA3_NAMESPACE);
    const kod = doc.Naglowek.KodFormularza;
    expect(kod['#text']).toBe('FA');
    expect(kod['@kodSystemowy']).toBe('FA (3)');
    expect(kod['@wersjaSchemy']).toBe('1-0E');
    expect(doc.Naglowek.WariantFormularza).toBe('3');
    expect(doc.Naglowek.DataWytworzeniaFa).toBe('2026-12-04T10:15:30Z');
    expect(doc.Naglowek.SystemInfo).toBe('Billanta');
  });

  it('identifies the seller by NIP without the PL prefix and the Polish buyer by NIP', () => {
    const doc = parse(generate());
    expect(doc.Podmiot1.DaneIdentyfikacyjne.NIP).toBe(SELLER_NIP);
    expect(doc.Podmiot1.Adres).toEqual({ KodKraju: 'PL', AdresL1: 'ul. Zmyślona 12', AdresL2: '87-100 Toruń' });
    expect(doc.Podmiot1.DaneKontaktowe.Email).toBe('faktury@pracownia.example');
    expect(doc.Podmiot2.DaneIdentyfikacyjne.NIP).toBe(BUYER_NIP);
    expect(doc.Podmiot2.DaneIdentyfikacyjne.Nazwa).toBe('Wymyślony Klient & Syn S.A.');
    expect(doc.Podmiot2.JST).toBe('2');
    expect(doc.Podmiot2.GV).toBe('2');
  });

  it('escapes XML in names', () => {
    expect(generate()).toContain('Wymyślony Klient &amp; Syn S.A.');
  });

  it('puts each rate into its own P_13/P_14 pair and sums P_15', () => {
    const fa = parse(generate()).Fa;
    expect(fa.KodWaluty).toBe('PLN');
    expect(fa.P_1).toBe('2026-12-04');
    expect(fa.P_2).toBe('FV/2026/12/007');
    // 450 × 23 % = 103.50; 99.99 × 8 % = 7.9992; 81 × 5 % = 4.05
    expect(fa.P_13_1).toBe('450.00');
    expect(fa.P_14_1).toBe('103.50');
    expect(fa.P_13_2).toBe('99.99');
    expect(fa.P_14_2).toBe('8.00');
    expect(fa.P_13_3).toBe('81.00');
    expect(fa.P_14_3).toBe('4.05');
    expect(fa.P_15).toBe('746.54');
    expect(fa.P_14_1W).toBeUndefined();
  });

  it('keeps the schema order of the rate fields', () => {
    const xml = generate();
    const order = ['P_13_1', 'P_14_1', 'P_13_2', 'P_14_2', 'P_13_3', 'P_14_3', 'P_15'].map((t) => xml.indexOf(`<${t}>`));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('writes the supply date only when it differs from the issue date', () => {
    expect(parse(generate()).Fa.P_6).toBe('2026-11-30');
    expect(parse(generate(invoice({ taxableSupplyDate: '2026-12-04' }))).Fa.P_6).toBeUndefined();
  });

  it('describes each line with name, unit, quantity, net price, net value and rate', () => {
    const rows = parse(generate()).Fa.FaWiersz;
    expect(rows).toHaveLength(3);
    expect(rows[0]).toEqual({
      NrWierszaFa: '1',
      P_7: 'Projekt graficzny',
      P_8A: 'godz.',
      P_8B: '3',
      P_9A: '150',
      P_11: '450.00',
      P_12: '23'
    });
    expect(rows[1].P_12).toBe('5');
    expect(rows[2].P_12).toBe('8');
    expect(rows[2].P_8A).toBeUndefined();
  });

  it('marks an ordinary invoice and fills the default annotations', () => {
    const fa = parse(generate()).Fa;
    expect(fa.RodzajFaktury).toBe('VAT');
    expect(fa.Adnotacje).toEqual({
      P_16: '2',
      P_17: '2',
      P_18: '2',
      P_18A: '2',
      Zwolnienie: { P_19N: '1' },
      NoweSrodkiTransportu: { P_22N: '1' },
      P_23: '2',
      PMarzy: { P_PMarzyN: '1' }
    });
  });

  it('writes the payment terms and the bank account', () => {
    const pay = parse(generate()).Fa.Platnosc;
    expect(pay.TerminPlatnosci.Termin).toBe('2026-12-18');
    expect(pay.FormaPlatnosci).toBe('6');
    expect(pay.RachunekBankowy).toEqual({
      NrRB: 'PL61109010140000071219812874',
      SWIFT: 'WBKPPLPP',
      NazwaBanku: 'Bank Przykładowy'
    });
    expect(pay.Zaplacono).toBeUndefined();
  });

  it('marks a paid invoice and maps cash and other payment methods', () => {
    const paid = parse(generate(invoice(), { paidAt: '2026-12-05T08:00:00Z', paymentMethod: 'cash' })).Fa.Platnosc;
    expect(paid.Zaplacono).toBe('1');
    expect(paid.DataZaplaty).toBe('2026-12-05');
    expect(paid.FormaPlatnosci).toBe('1');
    expect(paid.RachunekBankowy).toBeUndefined();
    expect(parse(generate(invoice(), { paymentMethod: 'card' })).Fa.Platnosc.FormaPlatnosci).toBe('2');
    const other = parse(generate(invoice(), { paymentMethod: 'other', paymentMethodLabel: 'Barter' })).Fa.Platnosc;
    expect(other.PlatnoscInna).toBe('1');
    expect(other.OpisPlatnosci).toBe('Barter');
  });

  it('writes the order number', () => {
    const fa = parse(generate(invoice({ orderNumber: 'ZAM-42' }))).Fa;
    expect(fa.WarunkiTransakcji.Zamowienia.NrZamowienia).toBe('ZAM-42');
  });

  it('repeats the VAT in PLN and the rate on each line for a foreign currency', () => {
    const fa = parse(generate(invoice({ currency: 'EUR', exchangeRate: 4.2345 }))).Fa;
    expect(fa.KodWaluty).toBe('EUR');
    expect(fa.P_14_1).toBe('103.50');
    expect(fa.P_14_1W).toBe('438.27'); // 103.50 × 4.2345 = 438.27075
    expect(fa.P_14_2W).toBe('33.88'); // 8.00 × 4.2345
    expect(fa.P_14_3W).toBe('17.15'); // 4.05 × 4.2345 = 17.149725
    expect(fa.FaWiersz[0].KursWaluty).toBe('4.2345');
  });

  it('refuses a foreign-currency invoice without the PLN rate', () => {
    expect(errorCode(() => generate(invoice({ currency: 'EUR' })))).toBe('ksef_exchange_rate_missing');
  });

  it('refuses a seller without a valid NIP', () => {
    const supplier = { ...invoice().supplier, dic: 'PL1112223333' };
    expect(errorCode(() => generate(invoice({ supplier })))).toBe('ksef_seller_nip_invalid');
  });

  it('refuses a rate Poland does not have', () => {
    const lineItems = [{ ...invoice().lineItems[0]!, vatRatePercent: 21 }];
    expect(errorCode(() => generate(invoice({ lineItems })))).toBe('ksef_vat_rate_unsupported');
  });

  it('refuses an invoice without lines', () => {
    expect(errorCode(() => generate(invoice({ lineItems: [] })))).toBe('ksef_no_lines');
  });

  it('identifies an EU buyer by its VAT number and uses 0 WDT for a zero rate', () => {
    const customer = {
      legalName: 'Fiktivní Odběratel s.r.o.',
      dic: 'CZ 12345679',
      address: { street: 'Smyšlená', houseNumber: '1', city: 'Brno', postalCode: '602 00', countryCode: 'CZ' }
    };
    const lineItems = [{ description: 'Krzesło', quantity: 4, unitPriceWithoutVat: 250, vatRate: 'zero' as const, vatRatePercent: 0 }];
    const doc = parse(generate(invoice({ customer, lineItems })));
    expect(doc.Podmiot2.DaneIdentyfikacyjne.KodUE).toBe('CZ');
    expect(doc.Podmiot2.DaneIdentyfikacyjne.NrVatUE).toBe('12345679');
    expect(doc.Fa.FaWiersz[0].P_12).toBe('0 WDT');
    expect(doc.Fa.P_13_6_2).toBe('1000.00');
    expect(doc.Fa.P_15).toBe('1000.00');
  });

  it('uses EL for a Greek buyer', () => {
    const customer = {
      legalName: 'Fictional Trading IKE',
      dic: 'EL123456789',
      address: { street: 'Odos 1', city: 'Athens', postalCode: '10431', countryCode: 'GR' }
    };
    const id = parse(generate(invoice({ customer }))).Podmiot2.DaneIdentyfikacyjne;
    expect(id.KodUE).toBe('EL');
    expect(id.NrVatUE).toBe('123456789');
  });

  it('uses 0 EX for a zero rate to a buyer outside the EU and NrID for its tax number', () => {
    const customer = {
      legalName: 'Imaginary Imports Ltd',
      dic: 'GB999000111',
      address: { street: '1 Nowhere Lane', city: 'Leeds', postalCode: 'LS1 1AA', countryCode: 'GB' }
    };
    const lineItems = [{ description: 'Krzesło', quantity: 1, unitPriceWithoutVat: 100, vatRate: 'zero' as const, vatRatePercent: 0 }];
    const doc = parse(generate(invoice({ customer, lineItems })));
    expect(doc.Podmiot2.DaneIdentyfikacyjne.KodKraju).toBe('GB');
    expect(doc.Podmiot2.DaneIdentyfikacyjne.NrID).toBe('GB999000111');
    expect(doc.Fa.FaWiersz[0].P_12).toBe('0 EX');
    expect(doc.Fa.P_13_6_3).toBe('100.00');
  });

  it('uses 0 KR for a zero rate to a Polish buyer', () => {
    const lineItems = [{ description: 'Usługa', quantity: 1, unitPriceWithoutVat: 100, vatRate: 'zero' as const, vatRatePercent: 0 }];
    const doc = parse(generate(invoice({ lineItems })));
    expect(doc.Fa.FaWiersz[0].P_12).toBe('0 KR');
    expect(doc.Fa.P_13_6_1).toBe('100.00');
  });

  it('writes BrakID for a consumer without a tax number', () => {
    const customer = { legalName: 'Jan Przykładowy', address: { street: 'ul. Polna 1', city: 'Gdańsk', postalCode: '80-001', countryCode: 'PL' } };
    const id = parse(generate(invoice({ customer }))).Podmiot2.DaneIdentyfikacyjne;
    expect(id.BrakID).toBe('1');
    expect(id.NIP).toBeUndefined();
  });

  it('writes domestic reverse charge as oo with P_18', () => {
    const fa = parse(generate(invoice(), { reverseCharge: true })).Fa;
    expect(fa.FaWiersz.map((r: { P_12: string }) => r.P_12)).toEqual(['oo', 'oo', 'oo']);
    expect(fa.P_13_10).toBe('630.99');
    expect(fa.P_13_1).toBeUndefined();
    expect(fa.P_15).toBe('630.99');
    expect(fa.Adnotacje.P_18).toBe('1');
  });

  it('writes reverse charge to an EU business as np II and outside the EU as np I', () => {
    const eu = { legalName: 'Fiktivní s.r.o.', dic: 'CZ12345679', address: { street: 'A 1', city: 'Brno', postalCode: '60200', countryCode: 'CZ' } };
    const euFa = parse(generate(invoice({ customer: eu }), { reverseCharge: true })).Fa;
    expect(euFa.FaWiersz[0].P_12).toBe('np II');
    expect(euFa.P_13_9).toBe('630.99');
    const us = { legalName: 'Fictional Inc', address: { street: '1 Main St', city: 'Austin', postalCode: '73301', countryCode: 'US' } };
    const usFa = parse(generate(invoice({ customer: us }), { reverseCharge: true })).Fa;
    expect(usFa.FaWiersz[0].P_12).toBe('np I');
    expect(usFa.P_13_8).toBe('630.99');
  });

  it('writes the small-business exemption as zw with its legal basis', () => {
    const fa = parse(generate(invoice(), { smallBusinessExempt: true })).Fa;
    expect(fa.FaWiersz[0].P_12).toBe('zw');
    expect(fa.P_13_7).toBe('630.99');
    expect(fa.P_14_1).toBeUndefined();
    expect(fa.Adnotacje.Zwolnienie).toEqual({ P_19: '1', P_19A: KSEF_SMALL_BUSINESS_BASIS });
  });

  it('needs no PLN rate when no VAT is charged', () => {
    expect(() => generate(invoice({ currency: 'EUR' }), { smallBusinessExempt: true })).not.toThrow();
  });

  describe('correction (credit note)', () => {
    const credit = invoice({
      invoiceNumber: 'FK/2026/12/001',
      lineItems: [{ description: 'Projekt graficzny', quantity: -1, unitPriceWithoutVat: 150, vatRate: 'base', vatRatePercent: 23 }]
    });

    it('writes KOR with the corrected invoice and negative differences', () => {
      const fa = parse(
        generate(credit, {
          documentType: 'credit_note',
          correctedInvoice: { number: 'FV/2026/12/007', issueDate: '2026-12-04' },
          correctionReason: 'Rabat'
        })
      ).Fa;
      expect(fa.RodzajFaktury).toBe('KOR');
      expect(fa.PrzyczynaKorekty).toBe('Rabat');
      expect(fa.DaneFaKorygowanej).toEqual({
        DataWystFaKorygowanej: '2026-12-04',
        NrFaKorygowanej: 'FV/2026/12/007',
        NrKSeFN: '1'
      });
      expect(fa.P_13_1).toBe('-150.00');
      expect(fa.P_14_1).toBe('-34.50');
      expect(fa.P_15).toBe('-184.50');
      expect(fa.FaWiersz[0].P_8B).toBe('-1');
      expect(fa.Platnosc).toBeUndefined();
    });

    it('references the KSeF number of the corrected invoice when given', () => {
      const ksefNumber = `${SELLER_NIP}-20261204-0A1B2C-3D4E5F-A7`;
      const fa = parse(
        generate(credit, { documentType: 'credit_note', correctedInvoice: { number: 'FV/2026/12/007', issueDate: '2026-12-04', ksefNumber } })
      ).Fa;
      expect(fa.DaneFaKorygowanej.NrKSeF).toBe('1');
      expect(fa.DaneFaKorygowanej.NrKSeFFaKorygowanej).toBe(ksefNumber);
      expect(fa.DaneFaKorygowanej.NrKSeFN).toBeUndefined();
    });

    it('refuses a malformed KSeF number and a correction without its invoice', () => {
      expect(
        errorCode(() =>
          generate(credit, { documentType: 'credit_note', correctedInvoice: { number: 'X', issueDate: '2026-12-04', ksefNumber: '123' } })
        )
      ).toBe('ksef_number_invalid');
      expect(errorCode(() => generate(credit, { documentType: 'credit_note' }))).toBe('ksef_corrected_invoice_missing');
    });
  });
});
