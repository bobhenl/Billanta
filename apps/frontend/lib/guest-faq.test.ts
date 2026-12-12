// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { GUEST_FAQ_VARIANTS, GUEST_FAQ_VARIANT_OF, guestFaqVariant } from '@/lib/guest-faq';
import { buildLlmsFullTxt } from '@/lib/llms';
import { pricingCountries } from '@/lib/pricing-caps';

const dir = new URL('../messages/', import.meta.url);
const faqOf = (l: string) => JSON.parse(readFileSync(new URL(`${l}.json`, dir), 'utf8')).guestInvoice.faq;
const LOCALES = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
const text = (faq: { q: string; a: string }[]) => faq.map((i) => `${i.q} ${i.a}`).join(' ');

describe('guest invoice FAQ', () => {
  it('picks the Czech, Slovak or general answers by the country', () => {
    assert.equal(guestFaqVariant('CZ'), 'cz');
    assert.equal(guestFaqVariant('cz'), 'cz');
    assert.equal(guestFaqVariant('SK'), 'sk');
    for (const c of ['US', 'DE', 'AT', 'PL', '']) assert.equal(guestFaqVariant(c), 'intl', c);
    assert.deepEqual(Object.values(GUEST_FAQ_VARIANT_OF).sort(), ['cz', 'sk']);
  });

  it('has every variant in every locale with as many questions as English', () => {
    const en = faqOf('en');
    for (const l of LOCALES) {
      const faq = faqOf(l);
      assert.equal(faq.items, undefined, `${l}: the old single list is gone`);
      assert.ok(faq.title && faq.professionsLead && faq.professionsLink, l);
      for (const v of GUEST_FAQ_VARIANTS) {
        assert.equal(faq[v]?.length, en[v].length, `${l} ${v}`);
        for (const i of faq[v]) assert.ok(i.q.trim() && i.a.trim(), `${l} ${v}`);
      }
    }
  });

  it('promises nothing Czech or Slovak to a visitor from elsewhere', () => {
    for (const l of LOCALES)
      assert.doesNotMatch(text(faqOf(l).intl), /ARES|RPO|IČO|DIČ|IČ DPH|QR Platba|PAY by square|ISDOC|EET|eKas|e-kas|Kč|10 /, l);
  });

  it('tells a Slovak business about eKasa and not the Czech EET', () => {
    for (const l of LOCALES) {
      assert.doesNotMatch(text(faqOf(l).sk), /EET/, l);
      assert.match(text(faqOf(l).sk), /e-?Kas|e-kas/i, l);
      assert.match(text(faqOf(l).cz), /EET 2\.0/, l);
    }
  });

  it('gives llms-full.txt the answers of each locale\'s own country', () => {
    const full = buildLlmsFullTxt();
    const has = (l: string, v: string) => faqOf(l)[v].every((i: { a: string }) => full.includes(`A: ${i.a}`));
    // The variant the page renders for the locale's own country, which is also what its FAQPage data describes.
    for (const l of ['cs', 'sk', 'en']) {
      const own = guestFaqVariant(pricingCountries(l).defaultCountry);
      assert.ok(has(l, own), `${l}: ${own}`);
      for (const v of GUEST_FAQ_VARIANTS) if (v !== own) assert.ok(!has(l, v), `${l}: not ${v}`);
    }
    assert.equal(guestFaqVariant(pricingCountries('sk').defaultCountry), 'sk');
  });
});
