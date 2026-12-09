import { describe, expect, it } from 'vitest';
import {
  buyerHasLeitwegId,
  countryFeatures,
  countryHolidayOn,
  countryPaymentTermsDays,
  enabledCountries,
  homeMarketCountries,
  isCountryWorkingDay,
  isEnabledCountry,
  isEuCrossBorderReverseCharge,
  nextCountryWorkingDay,
  normalizeTaxIds,
  parseCountryList,
  paymentQrSchemeFor,
  reverseChargeWording,
  smallBusinessNote,
  standardVatRate,
  taxIdFields,
  taxIdLabel,
  vatRateChoices,
  vatRatesOn,
  defaultLineVatRate,
  legacyVatRatesOn,
} from '../index.js';

describe('enabled countries', () => {
  it('parses the env list', () => {
    expect(parseCountryList(' pl, De ,x1,')).toEqual(['PL', 'DE']);
    expect(parseCountryList('ALL')).toBe('all');
    expect(parseCountryList(undefined)).toEqual([]);
  });

  it('always opens CZ and SK, a pack only when listed', () => {
    expect(isEnabledCountry('CZ')).toBe(true);
    expect(isEnabledCountry('sk')).toBe(true);
    expect(isEnabledCountry('DE')).toBe(false);
    expect(isEnabledCountry('DE', ['DE'])).toBe(true);
    expect(isEnabledCountry('DE', 'all')).toBe(true);
    // Listed but no pack: still closed.
    expect(isEnabledCountry('XX', ['XX'])).toBe(false);
    expect(enabledCountries(['PL', 'DE', 'XX'])).toEqual(['CZ', 'SK', 'DE', 'PL']);
  });
});

describe('features', () => {
  it('keeps CZ/SK-only features to CZ and SK', () => {
    expect(countryFeatures('CZ')).toMatchObject({ registryLookup: true, vatFilings: true, isdoc: true, eet: true, dataBox: true });
    expect(countryFeatures('SK')).toMatchObject({ registryLookup: true, vatFilings: true, isdoc: true, eet: false, dataBox: false });
    // DE has its own reviewed tax calendar, its e-invoice formats, reverse charge and the EPC code, none of the CZ/SK features.
    const de = countryFeatures('DE');
    const deOwn = ['packTaxCalendar', 'xrechnung', 'reverseCharge', 'paymentQr'];
    expect(Object.entries(de).every(([k, v]) => (k === 'hybridPdf' ? v === 'zugferd' : v === deOwn.includes(k)))).toBe(true);
    expect(countryFeatures('AT').xrechnung).toBe(false);
    expect(countryFeatures('CZ').xrechnung).toBe(false);
    expect(countryFeatures('PL')).toMatchObject({ ksefFile: true, isdoc: false });
    expect(countryFeatures('CZ').ksefFile).toBe(false);
    expect(countryFeatures('HU').ksefFile).toBe(false);
  });

  it('keeps Fio, the accountant directory and the CZ/SK import apps to CZ and SK', () => {
    const czSkOnly = { fioBank: true, accountantDirectory: true, czSkImportSources: true, czSkPayoutPlatforms: true };
    expect(countryFeatures('CZ')).toMatchObject(czSkOnly);
    expect(countryFeatures('SK')).toMatchObject(czSkOnly);
    for (const code of ['IE', 'DE', 'JP', 'US', 'CH']) {
      expect(countryFeatures(code)).toMatchObject({ fioBank: false, accountantDirectory: false, czSkImportSources: false, czSkPayoutPlatforms: false });
    }
  });

  it('offers a payment QR only where the invoice can print one', () => {
    expect(countryFeatures('CZ').paymentQr).toBe(true);
    expect(countryFeatures('IE').paymentQr).toBe(true);
    expect(countryFeatures('CH').paymentQr).toBe(true);
    expect(countryFeatures('JP').paymentQr).toBe(false);
    expect(countryFeatures('US').paymentQr).toBe(false);
    // FPS is in the HK pack but not printed.
    expect(countryFeatures('HK').paymentQr).toBe(false);
  });

  it('counts CZ and SK as one home market, a pack country alone', () => {
    expect(homeMarketCountries('CZ')).toEqual(['CZ', 'SK']);
    expect(homeMarketCountries('sk')).toEqual(['CZ', 'SK']);
    expect(homeMarketCountries(null)).toEqual(['CZ', 'SK']);
    expect(homeMarketCountries('IE')).toEqual(['IE']);
    expect(homeMarketCountries('JP')).toEqual(['JP']);
  });

  it('takes the payment term from the pack, 14 days in CZ/SK', () => {
    expect(countryPaymentTermsDays('CZ')).toBe(14);
    expect(countryPaymentTermsDays('SK')).toBe(14);
    expect(countryPaymentTermsDays('')).toBe(14);
    expect(countryPaymentTermsDays('ie')).toBe(30);
    expect(countryPaymentTermsDays('NZ')).toBe(20);
    expect(countryPaymentTermsDays('AU')).toBe(14);
    // A pack without a stated default keeps 14.
    expect(countryPaymentTermsDays('JP')).toBe(14);
  });

  it('derives XRechnung and the hybrid PDF from the pack formats', () => {
    expect(countryFeatures('DE')).toMatchObject({ xrechnung: true, hybridPdf: 'zugferd' });
    expect(countryFeatures('FR')).toMatchObject({ xrechnung: false, hybridPdf: 'facturx' });
    for (const code of ['CZ', 'SK', 'PL', 'AT', 'IT']) expect(countryFeatures(code)).toMatchObject({ xrechnung: false, hybridPdf: null });
    expect(buyerHasLeitwegId('de')).toBe(true);
    expect(buyerHasLeitwegId('AT')).toBe(false);
    expect(buyerHasLeitwegId('CZ')).toBe(false);
    expect(buyerHasLeitwegId(null)).toBe(false);
  });
});

describe('tax IDs', () => {
  it('maps a pack to the ico / dic columns and tax_ids', () => {
    const fields = taxIdFields('DE');
    expect(fields.map((f) => [f.kind, f.column, f.key])).toEqual([
      ['vat', 'dic', 'dic'],
      ['tax', 'tax_ids', 'tax'],
      ['company', 'ico', 'ico'],
    ]);
    expect(taxIdFields('CZ')).toEqual([]);
    expect(taxIdLabel('DE', 'dic', 'de')).toBe('USt-IdNr.');
    expect(taxIdLabel('DE', 'dic', 'cs')).toBe('VAT ID (USt-IdNr.)');
    expect(taxIdLabel('SK', 'dic', 'sk')).toBeNull();
  });

  it('normalises valid IDs and names the first invalid one', () => {
    expect(normalizeTaxIds('DE', { ico: 'hrb  12345', dic: '136695976', taxIds: { tax: '21/815/08150' } })).toEqual({
      ok: true,
      ico: 'HRB 12345',
      dic: 'DE136695976',
      taxIds: { tax: '21/815/08150' },
    });
    expect(normalizeTaxIds('DE', { dic: 'DE136695977' })).toEqual({ ok: false, invalid: 'dic' });
    expect(normalizeTaxIds('DE', { taxIds: { tax: '12' } })).toEqual({ ok: false, invalid: 'tax' });
    // Empty = no such ID (a sole trader without a register number).
    expect(normalizeTaxIds('DE', { ico: '', dic: undefined })).toEqual({ ok: true, ico: null });
  });

  it('leaves CZ / SK input as typed', () => {
    expect(normalizeTaxIds('CZ', { ico: '12345678', dic: 'CZ12345678' })).toEqual({ ok: true, ico: '12345678', dic: 'CZ12345678', taxIds: undefined });
  });
});

describe('VAT rate choice by date', () => {
  it('picks the set in force on the day', () => {
    expect(vatRateChoices('DE', '2020-06-30')).toEqual([19, 7, 0]);
    expect(vatRateChoices('DE', '2020-07-01')).toEqual([16, 5, 0]);
    expect(vatRateChoices('DE', '2020-12-31')).toEqual([16, 5, 0]);
    expect(vatRateChoices('DE', '2021-01-01')).toEqual([19, 7, 0]);
    expect(standardVatRate('DE', '2020-08-15')).toBe(16);
    expect(standardVatRate('DE', '2026-12-05')).toBe(19);
  });

  it('serves PL and keeps CZ / SK on VAT_RATES', () => {
    expect(standardVatRate('PL', '2026-01-01')).toBe(23);
    expect(vatRateChoices('PL', '2026-01-01')).toContain(8);
    expect(vatRateChoices('CZ', '2020-01-01')).toEqual([21, 12, 0]);
    expect(vatRateChoices('SK', '2026-01-01')).toEqual([23, 19, 5, 0]);
  });

  it('has no rate before the first set', () => {
    expect(vatRateChoices('DE', '1990-01-01')).toEqual([0]);
    expect(standardVatRate('DE', '1990-01-01')).toBeNull();
  });

  it('dates the CZ and SK sets too', () => {
    expect(vatRatesOn('SK', '2024-12-31')).toEqual([20, 10, 5, 0]);
    expect(vatRatesOn('SK', '2025-01-01')).toEqual([23, 19, 5, 0]);
    expect(vatRatesOn('SK', '2022-12-31')).toEqual([20, 10, 0]);
    expect(vatRatesOn('CZ', '2023-12-31')).toEqual([21, 15, 10, 0]);
    expect(vatRatesOn('CZ', '2024-01-01')).toEqual([21, 12, 0]);
    expect(vatRatesOn('DE', '2020-08-01')).toEqual([16, 5, 0]);
    expect(legacyVatRatesOn('SK', '2000-01-01')).toEqual([20, 10, 0]);
    expect(standardVatRate('SK', '2024-12-31')).toBe(20);
    expect(standardVatRate('SK', '2025-01-01')).toBe(23);
  });

  it('starts a new line on the standard rate of the seller country', () => {
    expect(defaultLineVatRate('CZ', true, '2026-01-01')).toBe(21);
    expect(defaultLineVatRate('SK', true, '2026-01-01')).toBe(23);
    expect(defaultLineVatRate('de', true, '2026-01-01')).toBe(19);
    expect(defaultLineVatRate('SK', false, '2026-01-01')).toBeNull();
    // No nationwide rate (US sales tax): 0, never the Czech 21 %.
    expect(defaultLineVatRate('US', true, '2026-01-01')).toBe(0);
  });
});

describe('EU reverse charge', () => {
  const base = { sellerCountry: 'DE', sellerVatRegistered: true, buyerCountry: 'FR', buyerVatId: 'FR40303265045' };

  it('applies between two member states when the buyer has a VAT ID', () => {
    expect(isEuCrossBorderReverseCharge(base)).toBe(true);
    expect(isEuCrossBorderReverseCharge({ ...base, sellerCountry: 'GR', buyerCountry: 'DE' })).toBe(true);
  });

  it('does not apply at home, outside the EU, to people or without a VAT ID', () => {
    expect(isEuCrossBorderReverseCharge({ ...base, buyerCountry: 'de' })).toBe(false);
    expect(isEuCrossBorderReverseCharge({ ...base, sellerCountry: 'GR', buyerCountry: 'EL' })).toBe(false);
    expect(isEuCrossBorderReverseCharge({ ...base, buyerCountry: 'CH' })).toBe(false);
    expect(isEuCrossBorderReverseCharge({ ...base, sellerCountry: 'GB' })).toBe(false);
    expect(isEuCrossBorderReverseCharge({ ...base, buyerVatId: ' ' })).toBe(false);
    expect(isEuCrossBorderReverseCharge({ ...base, buyerIsPerson: true })).toBe(false);
    expect(isEuCrossBorderReverseCharge({ ...base, sellerVatRegistered: false })).toBe(false);
  });

  it('words it from the pack, with English for the foreign buyer', () => {
    expect(reverseChargeWording('DE', 'de')).toEqual(['Steuerschuldnerschaft des Leistungsempfängers', 'Reverse charge – the recipient is liable for the VAT']);
    expect(reverseChargeWording('DE', 'en')).toEqual(['Reverse charge – the recipient is liable for the VAT']);
    // A pack without its own wording falls back to the directive.
    // Art. 106e ust. 1 pkt 18 ustawy o VAT prescribes "odwrotne obciążenie".
    expect(reverseChargeWording('PL', 'pl')![0]).toBe('odwrotne obciążenie');
    expect(reverseChargeWording('IS', 'is')![0]).toMatch(/^Reverse charge/);
    expect(reverseChargeWording('CZ', 'cs')).toBeNull();
  });

  it('gives the small-business note in the document language', () => {
    expect(smallBusinessNote('DE', 'de')).toMatch(/§ 19 UStG/);
    expect(smallBusinessNote('CZ', 'cs')).toBeNull();
  });
});

describe('payment QR by seller country', () => {
  const iban = 'DE89370400440532013000';

  it('uses EPC for a euro pack invoice in EUR', () => {
    expect(paymentQrSchemeFor('DE', { payeeIban: iban, currency: 'EUR' })).toBe('epc');
    expect(paymentQrSchemeFor('DE', { payeeIban: iban, currency: 'USD' })).toBeNull();
    expect(paymentQrSchemeFor('DE', { payeeIban: 'DE00370400440532013000', currency: 'EUR' })).toBeNull();
  });

  it('uses EPC for Dutch and Cypriot euro invoices', () => {
    expect(paymentQrSchemeFor('NL', { payeeIban: 'NL91ABNA0417164300', currency: 'EUR' })).toBe('epc');
    expect(paymentQrSchemeFor('CY', { payeeIban: 'CY17002001280000001200527600', currency: 'EUR' })).toBe('epc');
    expect(paymentQrSchemeFor('NL', { payeeIban: 'NL91ABNA0417164300', currency: 'USD' })).toBeNull();
  });

  it('keeps SPAYD / PAY by square for CZ and SK', () => {
    expect(paymentQrSchemeFor('CZ', { payeeIban: 'CZ6508000000192000145399', currency: 'EUR' })).toBe('spayd');
    expect(paymentQrSchemeFor('SK', { payeeIban: 'SK3112000000198742637541', currency: 'EUR' })).toBe('pay_by_square');
    expect(paymentQrSchemeFor(null, { payeeIban: 'CZ6508000000192000145399', currency: 'CZK' })).toBe('spayd');
  });
});

describe('working days of the tax country', () => {
  it('uses the pack holidays for a pack country', () => {
    // 3 Oct 2025 (Friday) is Tag der Deutschen Einheit, a working day in CZ.
    const unity = new Date(2025, 9, 3);
    expect(countryHolidayOn(unity, 'DE')?.key).toBe('publicHoliday');
    expect(isCountryWorkingDay(unity, 'DE')).toBe(false);
    expect(isCountryWorkingDay(unity, 'CZ')).toBe(true);
    expect(nextCountryWorkingDay(unity, 'DE')).toEqual(new Date(2025, 9, 6));
  });

  it('keeps the named CZ holidays', () => {
    expect(countryHolidayOn(new Date(2025, 6, 6), 'CZ')?.key).toBe('janHus');
  });
});
