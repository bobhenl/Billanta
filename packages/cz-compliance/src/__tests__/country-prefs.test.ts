import { describe, expect, it } from 'vitest';
import {
  countryPrefsOf,
  finnishPaymentFor,
  finnishReferenceFor,
  czSkAppsOn,
  defaultEinvoiceFormat,
  einvoiceFormatOf,
  einvoiceFormatsFor,
  paymentQrAvailable,
  paymentQrOn,
  paymentQrSchemeWith,
  swissQrBillOn,
  taxStatusNoteOn,
  taxStatusNoteOptional,
} from '../country-prefs.js';

const IE_IBAN = 'IE29AIBK93115212345678';
const SE_IBAN = 'SE4550000000058398257466';
const CZ_IBAN = 'CZ6508000000192000145399';

describe('countryPrefsOf', () => {
  it('keeps known values and drops the rest', () => {
    expect(countryPrefsOf({ paymentQr: false, einvoiceFormat: 'ubl', czSkApps: true, customerRegistry: 'DE', fiReference: 'rf', junk: 1 })).toEqual({
      paymentQr: false,
      taxStatusNote: null,
      einvoiceFormat: 'ubl',
      czSkApps: true,
      customerRegistry: 'DE',
      fiReference: 'rf',
    });
    expect(countryPrefsOf({ paymentQr: 'yes', einvoiceFormat: 'fatturapa', customerRegistry: '<x>', fiReference: 'iban' })).toEqual({
      paymentQr: null,
      taxStatusNote: null,
      einvoiceFormat: null,
      czSkApps: null,
      customerRegistry: null,
      fiReference: null,
    });
    expect(countryPrefsOf(null)).toEqual(countryPrefsOf({}));
    expect(countryPrefsOf([1])).toEqual(countryPrefsOf({}));
  });
});

describe('payment QR', () => {
  it('follows the pack when the company has not chosen', () => {
    expect(paymentQrOn('CZ', {})).toBe(true);
    expect(paymentQrOn('IE', {})).toBe(true);
    expect(paymentQrOn('DE', null)).toBe(true);
    expect(paymentQrOn('SE', {})).toBe(false);
    expect(paymentQrOn('JP', {})).toBe(false);
    expect(paymentQrOn('AU', {})).toBe(false);
  });

  it('is offered only where some code can be printed', () => {
    expect(paymentQrAvailable('SE')).toBe(true);
    expect(paymentQrAvailable('JP')).toBe(false);
    expect(paymentQrAvailable('AU')).toBe(false);
    // Switching it on cannot invent a code for Japan.
    expect(paymentQrOn('JP', { paymentQr: true })).toBe(false);
  });

  it('switched off drops the pack code, CZ / SK codes too', () => {
    expect(paymentQrSchemeWith('IE', {}, { payeeIban: IE_IBAN, currency: 'EUR' })).toBe('epc');
    expect(paymentQrSchemeWith('IE', { paymentQr: false }, { payeeIban: IE_IBAN, currency: 'EUR' })).toBeNull();
    expect(paymentQrSchemeWith('CZ', {}, { payeeIban: CZ_IBAN, currency: 'CZK' })).toBe('spayd');
    expect(paymentQrSchemeWith('CZ', { paymentQr: false }, { payeeIban: CZ_IBAN, currency: 'CZK' })).toBeNull();
  });

  it('switched on gives an EPC code for euro in a SEPA country without one in its pack', () => {
    expect(paymentQrSchemeWith('SE', {}, { payeeIban: SE_IBAN, currency: 'EUR' })).toBeNull();
    expect(paymentQrSchemeWith('SE', { paymentQr: true }, { payeeIban: SE_IBAN, currency: 'EUR' })).toBe('epc');
    expect(paymentQrSchemeWith('SE', { paymentQr: true }, { payeeIban: SE_IBAN, currency: 'SEK' })).toBeNull();
  });

  it('an unknown country keeps the CZ / SK code, as paymentQrSchemeFor does', () => {
    expect(paymentQrSchemeWith(null, {}, { payeeIban: CZ_IBAN, currency: 'CZK' })).toBe('spayd');
    expect(paymentQrSchemeWith(undefined, { paymentQr: false }, { payeeIban: CZ_IBAN, currency: 'CZK' })).toBeNull();
  });

  it('the Swiss QR-bill follows the switch', () => {
    expect(swissQrBillOn('CH', {})).toBe(true);
    expect(swissQrBillOn('CH', { paymentQr: false })).toBe(false);
    expect(swissQrBillOn('DE', { paymentQr: true })).toBe(false);
  });
});

describe('tax status note', () => {
  it('only the plain statement is optional', () => {
    expect(taxStatusNoteOptional('CZ')).toBe(true);
    expect(taxStatusNoteOptional('IE')).toBe(true);
    expect(taxStatusNoteOptional('AU')).toBe(true);
    // § 19 UStG and the JP note explain why no tax is charged.
    expect(taxStatusNoteOptional('DE')).toBe(false);
    expect(taxStatusNoteOptional('JP')).toBe(false);
    expect(taxStatusNoteOptional('US')).toBe(false);
  });

  it('is on by default and stays where the law wants it', () => {
    expect(taxStatusNoteOn('CZ', {})).toBe(true);
    expect(taxStatusNoteOn('CZ', { taxStatusNote: false })).toBe(false);
    expect(taxStatusNoteOn('AU', { taxStatusNote: false })).toBe(false);
    expect(taxStatusNoteOn('DE', { taxStatusNote: false })).toBe(true);
  });
});

describe('e-invoice format', () => {
  it('defaults per pack', () => {
    expect(defaultEinvoiceFormat('CZ')).toBe('isdoc');
    expect(defaultEinvoiceFormat('SK')).toBe('isdoc');
    expect(defaultEinvoiceFormat('DE')).toBe('xrechnung');
    expect(defaultEinvoiceFormat('IE')).toBe('ubl');
    expect(defaultEinvoiceFormat('JP')).toBeNull();
    expect(defaultEinvoiceFormat('AU')).toBeNull();
  });

  it('lists only what the country can use', () => {
    expect(einvoiceFormatsFor('CZ')).toEqual(['isdoc', 'ubl']);
    expect(einvoiceFormatsFor('DE')).toEqual(['xrechnung', 'ubl']);
    expect(einvoiceFormatsFor('JP')).toEqual(['ubl']);
  });

  it('takes the company choice when allowed', () => {
    expect(einvoiceFormatOf('CZ', { einvoiceFormat: 'ubl' })).toBe('ubl');
    expect(einvoiceFormatOf('IE', { einvoiceFormat: 'none' })).toBeNull();
    expect(einvoiceFormatOf('AU', { einvoiceFormat: 'ubl' })).toBe('ubl');
    // ISDOC has Czech tax fields; an Irish company keeps its default.
    expect(einvoiceFormatOf('IE', { einvoiceFormat: 'isdoc' })).toBe('ubl');
    expect(einvoiceFormatOf('IE', { einvoiceFormat: 'xrechnung' })).toBe('ubl');
  });
});

describe('Czech and Slovak apps', () => {
  it('shown at home, hidden elsewhere, either way overridable', () => {
    expect(czSkAppsOn('CZ', {})).toBe(true);
    expect(czSkAppsOn('IE', {})).toBe(false);
    expect(czSkAppsOn('IE', { czSkApps: true })).toBe(true);
    expect(czSkAppsOn('SK', { czSkApps: false })).toBe(false);
  });
});

describe('finnishReferenceFor', () => {
  const input = { invoiceNumber: '2026000123', currency: 'EUR' };
  it('gives FI companies a reference and nobody else', () => {
    expect(finnishReferenceFor('FI', {}, input)).toEqual({ kind: 'national', reference: '20260001230' });
    expect(finnishReferenceFor('EE', {}, input)).toBeNull();
    expect(finnishReferenceFor(null, {}, input)).toBeNull();
    expect(finnishReferenceFor('FI', {}, { ...input, invoiceNumber: null })).toBeNull();
  });
  it('follows the company choice over the automatic one', () => {
    expect(finnishReferenceFor('FI', { fiReference: 'rf' }, input)!.kind).toBe('rf');
    expect(finnishReferenceFor('FI', {}, { ...input, buyerCountry: 'SE' })!.kind).toBe('rf');
    expect(finnishReferenceFor('FI', { fiReference: 'national' }, { ...input, buyerCountry: 'SE' })!.kind).toBe('national');
  });
});

describe('finnishPaymentFor', () => {
  const input = { invoiceNumber: '2026000123', currency: 'EUR', iban: 'FI79 4405 2020 0360 82', amountDue: 281.65, dueDate: '2026-03-16' };

  it('gives the reference, its RF form for the EPC code and the version 4 bar code', () => {
    expect(finnishPaymentFor('FI', {}, input)).toEqual({
      kind: 'national',
      reference: '20260001230',
      display: '2 02600 01230',
      creditorReference: 'RF3620260001230',
      virtualBarcode: '479440520200360820002816500000000000020260001230260316',
    });
  });

  it('uses version 5 for an RF reference', () => {
    const fi = finnishPaymentFor('FI', { fiReference: 'rf' }, input)!;
    expect(fi.display).toBe('RF36 2026 0001 230');
    expect(fi.virtualBarcode).toBe('579440520200360820002816536000000000020260001230260316');
  });

  it('has no bar code without a euro amount due to a Finnish IBAN', () => {
    expect(finnishPaymentFor('FI', {}, { ...input, amountDue: 0 })!.virtualBarcode).toBeNull();
    expect(finnishPaymentFor('FI', {}, { ...input, currency: 'SEK' })!.virtualBarcode).toBeNull();
    expect(finnishPaymentFor('FI', {}, { ...input, iban: 'DE89370400440532013000' })!.virtualBarcode).toBeNull();
    expect(finnishPaymentFor('FI', {}, { ...input, iban: null })!.reference).toBe('20260001230');
  });

  it('is null outside Finland and without a number', () => {
    expect(finnishPaymentFor('SE', {}, input)).toBeNull();
    expect(finnishPaymentFor('FI', {}, { ...input, invoiceNumber: null })).toBeNull();
  });
});
