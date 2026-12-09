// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  bankProvidersFor,
  customerSearchRegistry,
  importSourcesFor,
  importTemplateCsv,
  invoiceCountryFilters,
  partyIdLabel,
  psd2DefaultCountry
} from '@/lib/country-ui';

const generic = { ico: 'Company ID', dic: 'VAT ID' };
const label = (column: 'ico' | 'dic', tenantCountry: string, partyCountry?: string | null, locale = 'en') =>
  partyIdLabel({ column, tenantCountry, partyCountry, locale, generic });

describe('partyIdLabel', () => {
  it('keeps IČO / DIČ for a Czech company and its Czech customers', () => {
    assert.equal(label('ico', 'CZ', 'CZ'), 'IČO');
    assert.equal(label('dic', 'CZ', null), 'DIČ');
    assert.equal(label('ico', 'IE', 'SK'), 'IČO');
  });

  it("names a pack country's IDs the way its pack does", () => {
    assert.equal(label('ico', 'IE', 'IE'), 'CRO number');
    assert.equal(label('dic', 'IE', null), 'VAT number');
    assert.equal(label('ico', 'JP', ''), 'Corporate number');
    assert.equal(label('dic', 'JP', 'JP'), 'Invoice registration number');
  });

  it('gives a party from a country without a pack the generic label outside CZ/SK', () => {
    assert.equal(label('ico', 'JP', 'BR'), 'Company ID');
    assert.equal(label('dic', 'IE', 'BR'), 'VAT ID');
    // A Czech company keeps the labels its people read.
    assert.equal(label('ico', 'CZ', 'BR'), 'IČO');
    // A pack with no VAT column (US) falls back too.
    assert.equal(label('dic', 'IE', 'US'), 'VAT ID');
  });
});

describe('importSourcesFor', () => {
  const all = ['fakturoid', 'idoklad', 'superfaktura', 'vyfakturuj', 'kros', 'billdu', 'bitfaktura', 'faktorio', 'invoiceNinja', 'excel'] as const;
  it('offers every app to a Czech or Slovak company', () => {
    assert.deepEqual(importSourcesFor(all, 'CZ'), [...all]);
    assert.deepEqual(importSourcesFor(all, 'SK'), [...all]);
  });
  it('drops the CZ/SK-only apps elsewhere', () => {
    assert.deepEqual(importSourcesFor(all, 'IE'), ['billdu', 'invoiceNinja', 'excel']);
    assert.deepEqual(importSourcesFor(all, 'JP'), ['billdu', 'invoiceNinja', 'excel']);
  });
});

describe('importTemplateCsv', () => {
  it('is Czech for CZ and English with the home currency elsewhere', () => {
    assert.match(importTemplateCsv('CZ', 'CZK'), /^Číslo faktury;Odběratel;IČO/);
    const ie = importTemplateCsv('IE', 'EUR');
    assert.match(ie, /^Invoice number;Customer;/);
    assert.match(ie, /;EUR;Paid;/);
    assert.doesNotMatch(ie, /IČO|DPH|CZK/);
    assert.match(importTemplateCsv('JP', 'jpy'), /;JPY;Paid;/);
  });
});

describe('bankProvidersFor', () => {
  it('offers Fio only to a Czech or Slovak company', () => {
    assert.deepEqual(bankProvidersFor('CZ', true), ['psd2', 'fio', 'paypal', 'stripe']);
    assert.deepEqual(bankProvidersFor('IE', true), ['psd2', 'paypal', 'stripe']);
    assert.deepEqual(bankProvidersFor('JP', false), ['paypal', 'stripe']);
  });
});

describe('psd2DefaultCountry', () => {
  it("preselects the company's own country when its banks are listed", () => {
    assert.equal(psd2DefaultCountry(['CZ', 'SK', 'IE'], 'IE'), 'IE');
    assert.equal(psd2DefaultCountry(['CZ', 'SK', 'IE'], 'CZ'), 'CZ');
    assert.equal(psd2DefaultCountry(['CZ', 'SK'], 'JP'), 'CZ');
    assert.equal(psd2DefaultCountry([], 'JP'), 'JP');
  });
});

describe('customerSearchRegistry', () => {
  it('keeps "auto" (ARES + RPO) for a Czech company only', () => {
    assert.equal(customerSearchRegistry('auto', 'CZ'), 'auto');
    assert.equal(customerSearchRegistry('auto', 'IE'), 'EU');
    assert.equal(customerSearchRegistry('auto', 'JP'), 'WORLD');
    assert.equal(customerSearchRegistry('auto', 'GB'), 'GB');
    // A register picked by hand stays.
    assert.equal(customerSearchRegistry('CZ', 'JP'), 'CZ');
  });
});

describe('invoiceCountryFilters', () => {
  it('lists the home market, then abroad', () => {
    assert.deepEqual(invoiceCountryFilters('CZ'), ['CZ', 'SK', 'foreign']);
    assert.deepEqual(invoiceCountryFilters('IE'), ['IE', 'foreign']);
    assert.deepEqual(invoiceCountryFilters('JP'), ['JP', 'foreign']);
  });
});
