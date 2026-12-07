import { describe, expect, it } from 'vitest';
import {
  COUNTRY_PACKS,
  INVOICE_CURRENCIES,
  amountFractionDigits,
  convertibleCurrencies,
  currencyMinorUnits,
  currencyOptionLabel,
  epcQrPayload,
  formatCurrencyAmount,
  generateSpaydString,
  invoiceCurrencyOptions,
  isInvoiceCurrency,
  paymentQrSchemeFor,
} from '../index.js';

describe('invoice currencies', () => {
  it('is exactly the ČNB list, the ECB list and every pack home currency', () => {
    expect([...INVOICE_CURRENCIES]).toEqual(convertibleCurrencies());
    for (const pack of Object.values(COUNTRY_PACKS)) expect(INVOICE_CURRENCIES).toContain(pack.currency);
    expect(INVOICE_CURRENCIES).not.toContain('XDR');
    expect(INVOICE_CURRENCIES).not.toContain('BGN');
  });

  it('accepts codes in any case and refuses the rest', () => {
    expect(isInvoiceCurrency('jpy')).toBe(true);
    expect(isInvoiceCurrency(' CHF ')).toBe(true);
    expect(isInvoiceCurrency('XDR')).toBe(false);
    expect(isInvoiceCurrency('BGN')).toBe(false);
    expect(isInvoiceCurrency(null)).toBe(false);
  });

  it('agrees with every pack on its minor units', () => {
    for (const [code, pack] of Object.entries(COUNTRY_PACKS)) expect(currencyMinorUnits(pack.currency), code).toBe(pack.currencyMinorUnits);
    expect(currencyMinorUnits('JPY')).toBe(0);
    expect(currencyMinorUnits('ISK')).toBe(0);
    expect(currencyMinorUnits('BHD')).toBe(3);
    expect(currencyMinorUnits('EUR')).toBe(2);
    expect(currencyMinorUnits(undefined)).toBe(2);
  });

  it('prints a zero-decimal currency whole, and keeps cents it cannot drop', () => {
    expect(formatCurrencyAmount(12345, 'JPY')).toBe('12345 JPY');
    expect(formatCurrencyAmount(259.14, 'JPY')).toBe('259.14 JPY');
    expect(formatCurrencyAmount(0.1 + 0.2 + 99.7, 'ISK')).toBe('100 ISK');
    expect(formatCurrencyAmount(1815, 'CZK')).toBe('1815.00 CZK');
    expect(formatCurrencyAmount(1.23, 'BHD')).toBe('1.230 BHD');
    expect(amountFractionDigits(-500, 'HUF')).toBe(0);
    expect(amountFractionDigits(-500.5, 'HUF')).toBe(2);
  });

  it('orders the picker: home, the common ones, then by localised name', () => {
    const cs = invoiceCurrencyOptions('CHF', 'cs');
    expect(cs.slice(0, 6)).toEqual(['CHF', 'EUR', 'USD', 'GBP', 'CZK', 'PLN']);
    expect(new Set(cs)).toEqual(new Set(INVOICE_CURRENCIES));
    expect(cs).toHaveLength(INVOICE_CURRENCIES.length);
    const czk = invoiceCurrencyOptions('CZK', 'en');
    expect(czk.slice(0, 5)).toEqual(['CZK', 'EUR', 'USD', 'GBP', 'PLN']);
    // English names: "Australian Dollar" before "Bahraini Dinar" before "Brazilian Real".
    const rest = czk.slice(5);
    expect(rest.indexOf('AUD')).toBeLessThan(rest.indexOf('BHD'));
    expect(rest.indexOf('BHD')).toBeLessThan(rest.indexOf('BRL'));
    // A legacy document keeps its currency at the end.
    expect(invoiceCurrencyOptions('CZK', 'en', 'bgn').at(-1)).toBe('BGN');
    expect(invoiceCurrencyOptions('CZK', 'en', 'JPY')).toHaveLength(INVOICE_CURRENCIES.length);
    expect(currencyOptionLabel('JPY', 'en')).toBe('JPY – Japanese Yen');
  });

  it('gives payment codes only where the scheme allows the currency', () => {
    // EPC is euro only, so a pack company invoicing in yen gets none.
    expect(paymentQrSchemeFor('DE', { payeeIban: 'DE89370400440532013000', currency: 'JPY' })).toBeNull();
    expect(paymentQrSchemeFor('DE', { payeeIban: 'DE89370400440532013000', currency: 'EUR' })).toBe('epc');
    expect(epcQrPayload({ name: 'A', iban: 'DE89370400440532013000', amount: 12345 })).toContain('EUR12345.00');
    // SPAYD carries any ISO 4217 code; AM always has the two decimals the format asks for.
    const spayd = generateSpaydString({ iban: 'CZ6508000000192000145399', amount: 12345, currency: 'jpy' });
    expect(spayd).toContain('AM:12345.00');
    expect(spayd).toContain('CC:JPY');
  });
});
