import { describe, expect, it } from 'vitest';
import { COUNTRY_PACKS } from '../countries/index.js';
import { isValidIban } from '../bank-account-validator.js';
import { countryInvoiceSample, defaultCountryFor, hasSampleNames, sampleIban, samplePrice, sampleTaxId } from '../country-samples.js';

const SAFE_NOW = ['AT', 'CY', 'DE', 'DK', 'EE', 'FI', 'IE', 'LT', 'LU', 'LV', 'MT', 'NL', 'SE', 'GB', 'CH', 'LI', 'AU', 'NZ', 'HK', 'SG', 'US', 'CA'];
const DAY = '2026-12-06';

describe('sampleTaxId', () => {
  it.each(Object.values(COUNTRY_PACKS).flatMap((pack) => pack.taxIds.map((spec, i) => [pack.code, spec, i] as const)))(
    '%s: valid, and not the published example',
    (_code, spec, i) => {
      const value = sampleTaxId(spec, i);
      // Some examples have no digits to shift; those may only fall back to themselves.
      if (/\d/.test(spec.example)) expect(spec.normalize(value)).not.toBe(spec.normalize(spec.example));
      expect(spec.validate(spec.normalize(value))).toBe(true);
    }
  );

  it('is stable across calls', () => {
    const spec = COUNTRY_PACKS.GB!.taxIds[1]!;
    expect(sampleTaxId(spec, 1)).toBe(sampleTaxId(spec, 1));
  });
});

describe('sampleIban', () => {
  it.each(['AT', 'CY', 'DE', 'DK', 'EE', 'FI', 'IE', 'LT', 'LU', 'LV', 'MT', 'NL', 'SE', 'GB', 'CH', 'LI'])('%s: valid check digits', (cc) => {
    const iban = sampleIban(cc)!;
    expect(iban.slice(0, 2)).toBe(cc);
    expect(isValidIban(iban)).toBe(true);
    expect(sampleIban(cc, 3)).not.toBe(iban);
  });

  it('is null without an IBAN format', () => {
    expect(sampleIban('US')).toBeNull();
    expect(sampleIban('AU')).toBeNull();
    expect(sampleIban('SG')).toBeNull();
  });
});

describe('samplePrice', () => {
  it('scales and rounds to two significant digits', () => {
    expect(samplePrice(1200, 'EUR')).toBe(1200);
    expect(samplePrice(1200, 'SEK')).toBe(13000);
    expect(samplePrice(60, 'AUD')).toBe(90);
    expect(samplePrice(15, 'HKD')).toBe(120);
  });
});

describe('countryInvoiceSample', () => {
  it.each(SAFE_NOW)('%s: built from the pack', (cc) => {
    const pack = COUNTRY_PACKS[cc]!;
    const s = countryInvoiceSample(cc, DAY)!;
    expect(hasSampleNames(cc)).toBe(true);
    expect(s.currency).toBe(pack.currency);
    expect(s.taxIds.map((t) => t.label)).toEqual(pack.taxIds.map((t) => t.label.en));
    expect(s.requirements).toBe(pack.invoice.requirements);
    expect(s.retentionYears).toBe(pack.invoice.retentionYears);
    if (s.standardRate != null) {
      expect(s.rates[0]).toBe(s.standardRate);
      expect(s.lines.every((l) => l.taxRate === s.standardRate)).toBe(true);
    }
    expect(s.supplier.name).not.toBe(s.customer.name);
  });

  it.each([
    ['JP', 'JPY', 10],
    ['TH', 'THB', 7],
    ['KR', 'KRW', 10],
  ])('%s: fictitious parties in the local script and the local rate', (cc, currency, rate) => {
    const s = countryInvoiceSample(cc, DAY)!;
    expect(hasSampleNames(cc)).toBe(true);
    expect([s.currency, s.standardRate]).toEqual([currency, rate]);
    expect(s.supplier.name).not.toBe(s.customer.name);
    expect(s.supplier.name).toMatch(/[^\x00-\x7F]/);
  });

  it('follows the pack, not a fixed table', () => {
    const gb = countryInvoiceSample('GB', DAY)!;
    const de = countryInvoiceSample('DE', DAY, 'de')!;
    expect([gb.currency, gb.standardRate, gb.formatLocale]).toEqual(['GBP', 20, 'en-GB']);
    expect([de.currency, de.standardRate, de.formatLocale]).toEqual(['EUR', 19, 'de-DE']);
    expect(de.taxIds[0]!.label).toBe(COUNTRY_PACKS.DE!.taxIds[0]!.label.de);
    expect(countryInvoiceSample('AU', DAY)!.title).toBe('Tax invoice');
  });

  it('has no rate where the country has no nationwide one', () => {
    const us = countryInvoiceSample('US', DAY)!;
    expect(us.taxKind).toBe('sales_tax');
    expect(us.standardRate).toBeNull();
    expect(us.rates).toEqual([]);
    expect(countryInvoiceSample('HK', DAY)!.taxName).toBeNull();
  });

  it('leaves CZ, SK and unknown codes to their own paths', () => {
    expect(countryInvoiceSample('CZ', DAY)).toBeNull();
    expect(countryInvoiceSample('SK', DAY)).toBeNull();
    expect(countryInvoiceSample('XX', DAY)).toBeNull();
  });
});

describe('defaultCountryFor', () => {
  const all = ['CZ', 'SK', 'AT', 'CH', 'DE', 'IE', 'GB', 'AU', 'US'];

  it('keeps Czech and Slovak visitors at home', () => {
    expect(defaultCountryFor('cs', all)).toBe('CZ');
    expect(defaultCountryFor('sk', all)).toBe('SK');
  });

  it('picks the main country of the language, then another one that speaks it', () => {
    expect(defaultCountryFor('de', all)).toBe('DE');
    expect(defaultCountryFor('de', ['CZ', 'SK', 'CH', 'AT'])).toBe('CH');
    expect(defaultCountryFor('en', all)).toBe('GB');
    expect(defaultCountryFor('en', ['CZ', 'SK', 'IE', 'AU'])).toBe('AU');
  });

  it('falls back to Czechia when nothing offered fits', () => {
    expect(defaultCountryFor('en', ['CZ', 'SK'])).toBe('CZ');
    expect(defaultCountryFor('uk', all)).toBe('CZ');
    expect(defaultCountryFor('pl', ['SK', 'DE'])).toBe('SK');
  });
});
