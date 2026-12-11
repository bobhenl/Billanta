// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { before, describe, it } from 'node:test';

let m: typeof import('./country-faq');
let cz: typeof import('@faktur/cz-compliance');
let createTranslator: typeof import('next-intl').createTranslator;
let taxValues: typeof import('./tax-names').taxValues;
let landing: string[];
const msgs: Record<string, any> = {};

before(async () => {
  // Every pack country a deployment can open, so the FAQ is checked for all of them.
  process.env.EXTRA_COUNTRIES = 'all';
  m = await import('./country-faq');
  cz = await import('@faktur/cz-compliance');
  ({ createTranslator } = await import('next-intl'));
  ({ taxValues } = await import('./tax-names'));
  landing = (await import('./open-countries')).landingCountries();
  for (const l of ['en', 'cs', 'sk']) msgs[l] = JSON.parse(readFileSync(new URL(`../messages/${l}.json`, import.meta.url), 'utf8'));
});

const TODAY = '2026-12-11';
const tr = (locale: string, namespace: string) => createTranslator({ locale, messages: msgs[locale], namespace: namespace as never }) as unknown as import('./pack-labels').Translate;

function build(code: string, locale: string) {
  const sample = cz.countryInvoiceSample(code, TODAY, locale)!;
  const pack = cz.countryPack(code)!;
  const taxes = taxValues(code, locale, msgs[locale].taxNames, msgs[locale].countrySample.taxFallback);
  const input = { t: tr(locale, 'countryLanding'), ts: tr(locale, 'countrySample'), locale, sample, pack, taxes };
  return { sample, pack, facts: m.countryFacts(input), faq: m.countryFaq({ ...input, today: TODAY }) };
}

const answer = (faq: { q: string; a: string }[], key: string, code: string, locale: string, vars: Record<string, string>) => {
  const q = tr(locale, 'countryLanding')(`faq.${key}`, vars);
  return faq.find((e) => e.q === q)?.a;
};

describe('country FAQ', () => {
  for (const locale of ['en', 'cs', 'sk']) {
    it(`names the country in every question and fills every answer (${locale})`, () => {
      assert.ok(landing.length > 10);
      for (const code of landing) {
        const { faq, facts } = build(code, locale);
        assert.ok(faq.length >= 3 && faq.length <= 6, `${code}: ${faq.length} questions`);
        assert.ok(faq.filter((e) => /Billanta/.test(e.q + e.a)).length <= 1, `${code}: Billanta more than once`);
        for (const { q, a } of faq) {
          assert.ok(q.includes(facts.v.name), `${code}: "${q}" does not name ${facts.v.name}`);
          assert.doesNotMatch(q + a, /[{}—]|undefined|\bnull\b/, `${code}: ${q} ${a}`);
          // A label in the middle of a sentence starts lower case ("a unique invoice number").
          assert.doesNotMatch(a, /, A /, `${code}: ${a}`);
          assert.doesNotMatch(a, /(your|faktu[řr]e) \p{Lu}\p{Ll}/u, `${code}: ${a}`);
        }
      }
    });
  }

  it('asks "do I need a VAT number" only with a turnover limit, and then keeps the limit out of the rates answer', () => {
    let asked = 0;
    for (const code of landing) {
      const { sample, faq, facts } = build(code, 'en');
      const limit = sample.smallBusiness ? { amount: sample.smallBusiness.threshold, currency: sample.smallBusiness.currency } : sample.registrationThreshold;
      const vatId = answer(faq, 'vatIdQ', code, 'en', facts.v);
      const expected = Boolean(limit) && (sample.taxKind === 'vat' || sample.taxKind === 'gst');
      assert.equal(Boolean(vatId), expected, code);
      if (!vatId) continue;
      asked++;
      assert.match(vatId, /^No, not while/, code);
      assert.ok(vatId.includes(facts.money(limit!)), `${code}: ${vatId}`);
      const rates = answer(faq, 'ratesQ', code, 'en', facts.v)!;
      assert.ok(!rates.includes(facts.money(limit!)), `${code}: ${rates}`);
    }
    assert.ok(asked > 5);
  });

  it('falls back to the business numbers where no limit answers the VAT question (US sales tax)', () => {
    const { faq, facts } = build('US', 'en');
    assert.equal(answer(faq, 'vatIdQ', 'US', 'en', facts.v), undefined);
    assert.match(answer(faq, 'idsQ', 'US', 'en', facts.v)!, /EIN/);
  });

  it('answers e-invoicing with yes, not yet or no first, and names the formats', () => {
    const de = build('DE', 'en');
    const deA = answer(de.faq, 'einvoicingFormatQ', 'DE', 'en', de.facts.v)!;
    assert.match(deA, /^Yes, for invoices to public bodies and invoices between businesses\./);
    assert.match(deA, /XRechnung/);
    // UK mandates start in 2029: announced, not in force.
    const gb = build('GB', 'en');
    assert.match(answer(gb.faq, 'einvoicingFormatQ', 'GB', 'en', gb.facts.v)!, /^Not yet, but/);
    const us = build('US', 'en');
    assert.match(answer(us.faq, 'einvoicingQ', 'US', 'en', us.facts.v)!, /^No\. /);
  });

  it('leaves the format list out when a code has no name, instead of listing part of it', () => {
    // Portugal's 2027 mandate accepts 'pdf_qes', which has no name in FORMAT_NAMES.
    const pt = build('PT', 'en');
    assert.ok(pt.pack.einvoicing.some((x) => x.formats.includes('pdf_qes')));
    const a = answer(pt.faq, 'einvoicingQ', 'PT', 'en', pt.facts.v)!;
    assert.ok(a && !/Accepted formats/.test(a), a);
  });

  it('asks about the exchange rate where the pack names the rate list (PL, NBP)', () => {
    const pl = build('PL', 'en');
    const a = answer(pl.faq, 'currencyRateQ', 'PL', 'en', pl.facts.v)!;
    assert.match(a, /^The local currency in Poland is Polish Zloty \(PLN\)\./);
    assert.match(a, /Narodowy Bank Polski \(NBP\) rate from the last list published before the tax point/);
    // No rate list in the pack: the plain currency question.
    const de = build('DE', 'en');
    assert.ok(answer(de.faq, 'currencyQ', 'DE', 'en', de.facts.v));
  });
});
