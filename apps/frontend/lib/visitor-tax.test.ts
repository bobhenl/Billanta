// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { createTranslator } from 'next-intl';
import { visitorTaxName } from '@/lib/visitor-tax';

const DAY = '2026-12-09';
const messages = (l: string) => JSON.parse(readFileSync(new URL(`../messages/${l}.json`, import.meta.url), 'utf8'));

describe('visitor tax name', () => {
  it('takes the tax name from the country pack', () => {
    assert.equal(visitorTaxName('AU', DAY), 'GST');
    assert.equal(visitorTaxName('US', DAY), 'Sales tax');
    assert.equal(visitorTaxName('DE', DAY), 'VAT (Umsatzsteuer)');
  });

  it('says none for Czechia, Slovakia and a country without a pack', () => {
    assert.equal(visitorTaxName('CZ', DAY), 'none');
    assert.equal(visitorTaxName('SK', DAY), 'none');
    assert.equal(visitorTaxName('ZZ', DAY), 'none');
  });

  it('fills the guide copy with the name, or the plain word without one', () => {
    const fmt = (l: string, key: string, tax: string) =>
      createTranslator({ locale: l, messages: messages(l), namespace: 'countryAware' })(key as never, { tax } as never) as string;
    assert.equal(fmt('en', 'beginners.nonVatTitle', 'GST'), 'Not registered for GST');
    assert.equal(fmt('en', 'beginners.nonVatTitle', 'none'), 'Not registered for tax');
    assert.equal(fmt('cs', 'beginners.nonVatTitle', 'GST'), 'Bez registrace k dani (GST)');
    assert.equal(fmt('cs', 'beginners.nonVatTitle', 'none'), 'Bez registrace k dani');
    assert.equal(fmt('sk', 'beginners.nonVatTitle', 'none'), 'Bez registrácie pre daň');
  });

  it('keeps Czech and Slovak terms out of the abroad guide and about copy', () => {
    // Lookarounds, not \b: \b does not count Č as a letter, so it would miss DIČ.
    const CZ_SK = /(?<!\p{L})(IČO|DIČ|DPH|ARES|ISDOC|OSVČ|živnostník\p{L}*|Kč|ČNB|DUZP)(?!\p{L})|v Česku a na Slovensku/u;
    for (const l of ['cs', 'sk', 'en']) {
      const m = messages(l);
      const texts = [
        ...['firstInvoice', 'beginners', 'advanced', 'about'].flatMap((ns) => JSON.stringify(m.countryAware[ns])),
        ...['first', 'beginners', 'advanced', 'accountants'].map((k) => m.learnPages.common.pages[k].body as string)
      ];
      for (const s of texts) assert.doesNotMatch(s, CZ_SK, `${l}: ${s.slice(0, 120)}`);
      // The about page abroad does not name the two countries either; its CZ/SK text does.
      assert.doesNotMatch(JSON.stringify(m.countryAware.about), /Česk|Slovensk|Czech|Slovak/u, l);
    }
  });
});
