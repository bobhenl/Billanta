// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { relatedTools } from '@/lib/market-hubs';
import { CALCULATORS, GUIDES, isPublishedIn, type Calculator, type Guide } from '@/lib/public-tools';

const tools = Object.fromEntries(['cs', 'sk', 'en'].map((l) => [l, JSON.parse(readFileSync(new URL(`../messages/${l}.json`, import.meta.url), 'utf8')).tools]));
const slugs = (x: { slug: string }[]) => x.map((i) => i.slug);
// What RelatedToolsList prints: the calculator's name abroad where it has one.
const names = (lang: string, r: { calculators: Calculator[]; guides: Guide[] }, abroad: boolean) => [
  ...r.calculators.map((c) => (abroad && tools[lang].calculators.items[c.key].nameAbroad) || tools[lang].calculators.items[c.key].name),
  ...r.guides.map((g) => tools[lang].guides.items[g.key].name)
];
// Czech and Slovak items a visitor from elsewhere has no use for.
const HOME = /IČO|ISDOC|OSVČ|SZČO|Slovak|Sloven|ČNB|Czech|Česk|DPH|ARES/i;

describe('related tools', () => {
  it('keeps the Czech and Slovak list as it was: every published page but the current one', () => {
    for (const l of ['cs', 'sk', 'en']) {
      const r = relatedTools(l, 'vat', false);
      assert.deepEqual(slugs(r.calculators), slugs(CALCULATORS.filter((c) => c.slug !== 'vat' && isPublishedIn(c, l))), l);
      assert.deepEqual(slugs(r.guides), slugs(GUIDES.filter((g) => isPublishedIn(g, l))), l);
    }
    assert.ok(slugs(relatedTools('cs', 'vat', false).calculators).includes('isdoc-viewer'));
    assert.ok(!slugs(relatedTools('sk', 'vat', false).calculators).includes('qr-payment'));
  });

  it('gives a visitor from elsewhere only the tools and guides for anywhere', () => {
    const r = relatedTools('en', 'vat', true);
    assert.deepEqual(slugs(r.calculators), ['company-lookup', 'due-date']);
    assert.deepEqual(slugs(r.guides), ['crypto-tax', 'invoicing-by-profession']);
    assert.deepEqual(slugs(relatedTools('en', 'due-date', true).calculators), ['company-lookup']);
    assert.deepEqual(slugs(relatedTools('en', 'crypto-tax', true).guides), ['invoicing-by-profession']);
  });

  it('names nothing Czech or Slovak abroad, in any language, on any page', () => {
    for (const l of ['cs', 'sk', 'en'])
      for (const current of [...CALCULATORS, ...GUIDES].map((x) => x.slug)) {
        for (const n of names(l, relatedTools(l, current, true), true)) assert.doesNotMatch(n, HOME, `${l} ${current}: ${n}`);
        // The pattern does catch the Czech and Slovak items, so the check above means something.
        assert.ok(names(l, relatedTools(l, current, false), false).some((n) => HOME.test(n)), `${l} ${current}`);
      }
  });
});
