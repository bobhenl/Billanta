// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { countryTemplateFor, countryTemplateName, countryTemplates, countryTemplateSample } from './country-templates';
import { taxForms } from './tax-names';

const DAY = '2026-12-09';
const slugs = (c: string) => countryTemplates(c)?.map((x) => `${x.slug}:${x.kind}`);
const msgs = Object.fromEntries(['cs', 'sk', 'en'].map((l) => [l, JSON.parse(readFileSync(new URL(`../messages/${l}.json`, import.meta.url), 'utf8'))]));
const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? `{${k}}`);
const name = (c: string, slug: string, lang: string) => {
  const tpl = countryTemplateFor(c, slug)!;
  const n = countryTemplateName(c, tpl.kind, lang, msgs[lang].taxNames);
  return fill(msgs[lang].countryTemplates.names[n.key], n.values);
};
// Czech and Slovak VAT terms that must not reach a visitor from another country.
const CZ_SK = /identifik|DPH|Kč|CZK|IČO|česk|czech|slovak|slovensk|§/i;

describe('invoice templates by country', () => {
  it('leaves Czechia and Slovakia on their own set', () => {
    assert.equal(countryTemplates('CZ'), null);
    assert.equal(countryTemplates('sk'), null);
    assert.equal(countryTemplateFor('CZ', 'identified-person'), null);
  });

  it('gives Australia a tax invoice and an invoice without GST, and no identified person or Czech reverse charge', () => {
    assert.deepEqual(slugs('AU'), ['non-vat-payer:unregistered', 'vat-payer:registered', 'proforma-invoice:proforma', 'credit-note:creditNote']);
    assert.equal(countryTemplateFor('AU', 'identified-person'), null);
    assert.equal(countryTemplateFor('AU', 'reverse-charge'), null);
    assert.equal(name('AU', 'vat-payer', 'en'), 'Tax invoice');
    assert.equal(name('AU', 'non-vat-payer', 'en'), 'Invoice without GST');
  });

  it('gives EU countries the EU reverse charge for services, never the identified person', () => {
    assert.deepEqual(slugs('DE'), ['non-vat-payer:unregistered', 'vat-payer:registered', 'proforma-invoice:proforma', 'credit-note:creditNote', 'reverse-charge:euReverseCharge']);
    assert.equal(countryTemplateFor('DE', 'identified-person'), null);
    // Liechtenstein is not in the EU.
    assert.equal(countryTemplateFor('LI', 'reverse-charge'), null);
    assert.equal(countryTemplateFor('LI', 'non-vat-payer')?.kind, 'unregistered');
  });

  it('gives the US invoices with and without sales tax', () => {
    assert.deepEqual(slugs('US'), ['non-vat-payer:unregistered', 'vat-payer:registered', 'proforma-invoice:proforma', 'credit-note:creditNote']);
    assert.equal(name('US', 'vat-payer', 'en'), 'Invoice with sales tax');
    assert.equal(name('US', 'non-vat-payer', 'en'), 'Invoice without sales tax');
  });

  it('offers only a plain invoice where there is no consumption tax, and no untaxed variant without a threshold', () => {
    assert.deepEqual(slugs('HK'), ['non-vat-payer:plain', 'proforma-invoice:proforma', 'credit-note:creditNote']);
    assert.equal(countryTemplateFor('KR', 'non-vat-payer'), null);
  });

  it('declines a translated tax name in Czech and Slovak and keeps an acronym as it is', () => {
    assert.equal(name('US', 'vat-payer', 'cs'), 'Faktura s daní z prodeje (sales tax)');
    assert.equal(name('US', 'non-vat-payer', 'cs'), 'Faktura bez daně z prodeje (sales tax)');
    assert.equal(name('US', 'vat-payer', 'sk'), 'Faktúra s daňou z predaja (sales tax)');
    assert.equal(name('US', 'non-vat-payer', 'sk'), 'Faktúra bez dane z predaja (sales tax)');
    assert.equal(name('AU', 'non-vat-payer', 'cs'), 'Faktura bez GST');
    assert.equal(name('DE', 'vat-payer', 'cs'), 'Faktura s VAT (Umsatzsteuer)');
    assert.equal(name('GB', 'non-vat-payer', 'sk'), 'Faktúra bez VAT');
  });

  it('fills every tax placeholder of the template texts', () => {
    for (const lang of ['en', 'cs', 'sk'])
      for (const c of ['US', 'AU', 'DE', 'GB', 'LI'])
        for (const x of countryTemplates(c)!) {
          const v = { ...taxForms(c, lang, msgs[lang].taxNames), country: 'X' };
          const m = msgs[lang].countryTemplates;
          for (const text of [m.leads[x.kind], m.when[x.kind], m.unregisteredNote].filter(Boolean))
            assert.doesNotMatch(fill(text, v), /\{tax/, `${c} ${x.kind} ${lang}`);
        }
  });

  it('names every template without Czech or Slovak terms, in all three languages', () => {
    for (const c of ['AU', 'DE', 'US', 'LI', 'HK', 'GB', 'NZ'])
      for (const lang of ['en', 'cs', 'sk'])
        for (const x of countryTemplates(c)!) assert.doesNotMatch(name(c, x.slug, lang), CZ_SK, `${c} ${x.slug} ${lang}`);
  });
});

describe('country template samples', () => {
  it('charges no tax on an untaxed invoice and prints the small-business note', () => {
    const de = countryTemplateSample('DE', 'unregistered', DAY, 'en')!;
    assert.equal(de.standardRate, null);
    assert.ok(de.lines.every((l) => l.taxRate === null));
    assert.ok(de.noTax);
    assert.match(de.notes.join(' '), /19/);
    assert.ok(!de.taxIds.some((x) => x.kind === 'vat'));
    const reg = countryTemplateSample('DE', 'registered', DAY, 'en')!;
    assert.equal(reg.standardRate, 19);
    assert.ok(!reg.noTax);
  });

  it('bills an EU reverse charge to a business in another member state, with the reverse charge wording', () => {
    const at = countryTemplateSample('AT', 'euReverseCharge', DAY, 'en')!;
    assert.equal(at.customerCountry, 'DE');
    assert.equal(at.standardRate, null);
    assert.ok(at.notes.length > 0);
    assert.equal(countryTemplateSample('DE', 'euReverseCharge', DAY, 'en')!.customerCountry, 'AT');
  });

  it('keeps the pack currency and the prescribed title on the registered invoice', () => {
    const au = countryTemplateSample('AU', 'registered', DAY, 'en')!;
    assert.equal(au.currency, 'AUD');
    assert.equal(au.title, 'Tax invoice');
    assert.equal(countryTemplateSample('AU', 'proforma', DAY, 'en')!.title, null);
  });

  it('takes an amount back on a credit note', () => {
    const cn = countryTemplateSample('US', 'creditNote', DAY, 'en')!;
    assert.ok(cn.lines.length > 0 && cn.lines.every((l) => l.quantity < 0));
  });

  it('has no sample for Czechia', () => {
    assert.equal(countryTemplateSample('CZ', 'registered', DAY, 'cs'), null);
  });
});
