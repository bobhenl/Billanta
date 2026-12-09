// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { taxForms, taxLabel, taxValues, type TaxPhrases } from './tax-names';

const msgs = Object.fromEntries(['cs', 'sk', 'en'].map((l) => [l, JSON.parse(readFileSync(new URL(`../messages/${l}.json`, import.meta.url), 'utf8'))]));
const phrases = (l: string) => msgs[l].taxNames as TaxPhrases;

describe('tax names in a sentence', () => {
  it('translates and declines a descriptive name in Czech and Slovak, with the English term in brackets', () => {
    assert.deepEqual(taxForms('US', 'cs', phrases('cs')), {
      tax: 'daň z prodeje (sales tax)',
      taxGen: 'daně z prodeje (sales tax)',
      taxDat: 'dani z prodeje (sales tax)',
      taxIns: 'daní z prodeje (sales tax)'
    });
    assert.equal(taxForms('US', 'sk', phrases('sk')).taxIns, 'daňou z predaja (sales tax)');
    assert.equal(taxForms('JP', 'cs', phrases('cs')).taxGen, 'daně ze spotřeby (consumption tax)');
  });

  it('keeps an English name in English, lower case inside a sentence', () => {
    assert.equal(taxForms('US', 'en', phrases('en')).taxGen, 'sales tax');
    assert.equal(taxForms('JP', 'en', phrases('en')).tax, 'consumption tax');
  });

  it('keeps an acronym as the pack spells it, and never calls a foreign VAT "DPH"', () => {
    for (const l of ['cs', 'sk', 'en']) {
      assert.equal(taxForms('AU', l, phrases(l)).taxGen, 'GST');
      assert.equal(taxForms('DE', l, phrases(l)).taxIns, 'VAT (Umsatzsteuer)');
      assert.equal(taxForms('CH', l, phrases(l)).tax, 'VAT (MWST)');
      for (const c of ['AU', 'DE', 'CH', 'GB', 'FR', 'NZ']) assert.doesNotMatch(Object.values(taxForms(c, l, phrases(l))).join(' '), /DPH|daň/i, `${c} ${l}`);
    }
  });

  it('leaves German nouns capitalised', () => {
    assert.equal(taxForms('DE', 'de', phrases('en')).tax, 'Umsatzsteuer (USt.)');
  });

  it('is empty without a tax, and the values fall back to the given word', () => {
    assert.equal(taxForms('HK', 'cs', phrases('cs')).tax, '');
    assert.equal(taxLabel('HK', 'cs', phrases('cs')), null);
    assert.deepEqual(taxValues('HK', 'en', phrases('en'), 'tax'), { tax: 'tax', taxGen: 'tax', taxDat: 'tax', taxIns: 'tax', Tax: 'Tax' });
  });

  it('capitalises a standalone label', () => {
    assert.equal(taxLabel('US', 'cs', phrases('cs')), 'Daň z prodeje (sales tax)');
    assert.equal(taxLabel('US', 'en', phrases('en')), 'Sales tax');
    assert.equal(taxLabel('AU', 'sk', phrases('sk')), 'GST');
    assert.equal(taxValues('US', 'sk', phrases('sk'), 'daň').Tax, 'Daň z predaja (sales tax)');
  });

  it('has the same phrases in cs, sk and en, every case filled', () => {
    const shape = (l: string) => Object.entries(phrases(l)).map(([k, v]) => `${k}:${Object.keys(v).join(',')}`);
    assert.deepEqual(shape('cs'), shape('en'));
    assert.deepEqual(shape('sk'), shape('en'));
    for (const l of ['cs', 'sk', 'en']) for (const v of Object.values(phrases(l))) for (const s of Object.values(v)) assert.ok(s.trim());
  });

  it('gives every countrySample text the values it uses', () => {
    const v = taxValues('US', 'cs', phrases('cs'), 'daň');
    for (const l of ['cs', 'sk', 'en']) {
      const texts = JSON.stringify(msgs[l].countrySample);
      for (const [, name] of texts.matchAll(/\{(tax\w*|Tax)\}/g)) assert.ok(name! in v, `${l} {${name}}`);
    }
  });
});
