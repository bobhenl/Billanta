// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadMarkets, MARKET_COUNTRIES } from './competitor-markets';
import { COUNTRY_APPS, IMPORT_APPS, importApp, importAppsFor, topImportAppNames } from './import-apps';

describe('import apps', () => {
  it('covers every compared brand of every market, in the table order', async () => {
    const markets = await loadMarkets();
    assert.deepEqual(Object.keys(COUNTRY_APPS).sort(), [...MARKET_COUNTRIES].sort());
    for (const market of markets) {
      const brands = market.brands.map((b) => b.key);
      assert.deepEqual(COUNTRY_APPS[market.country], brands, market.country);
      for (const key of brands) assert.ok(importApp(key), `${market.country}: ${key} has no import entry`);
    }
  });

  it('lists each app once and only apps some market compares', () => {
    const keys = IMPORT_APPS.map((a) => a.key);
    assert.equal(new Set(keys).size, keys.length);
    const used = new Set(Object.values(COUNTRY_APPS).flat());
    assert.deepEqual(keys.filter((k) => !used.has(k)), []);
  });

  it("puts the company's own country's apps first", () => {
    const au = importAppsFor('au');
    assert.equal(au.home, 4);
    assert.deepEqual(au.apps.slice(0, 4).map((a) => a.key), ['xero', 'myob', 'quickbooks', 'zoho-invoice']);
    assert.equal(au.apps.length, IMPORT_APPS.length);
    // The rest alphabetically, the Australian ones not repeated.
    const rest = au.apps.slice(4).map((a) => a.name);
    assert.deepEqual(rest, [...rest].sort((a, b) => a.localeCompare(b, 'en')));
    assert.ok(!rest.includes('MYOB'));

    const de = importAppsFor('DE');
    assert.deepEqual(de.apps.slice(0, de.home).map((a) => a.key), ['lexware-office', 'sevdesk', 'papierkram', 'fastbill']);
  });

  it('has no home apps for a country without a market', () => {
    assert.equal(importAppsFor('CZ').home, 0);
    assert.deepEqual(topImportAppNames('PL'), []);
  });

  it("names the country's top apps for the hub", () => {
    assert.deepEqual(topImportAppNames('JP'), ['freee', 'Money Forward', 'Misoca']);
    assert.deepEqual(topImportAppNames('NZ', 2), ['Xero', 'MYOB']);
  });

  it('marks MYOB as recognised and Invoice Ninja as having its own steps', () => {
    assert.equal(importApp('myob')?.kind, 'invoices');
    assert.equal(importApp('invoice-ninja')?.source, 'invoiceNinja');
    assert.equal(importApp('lexware-office')?.kind, 'contacts');
    assert.equal(importApp('xero')?.kind, 'generic');
  });
});
