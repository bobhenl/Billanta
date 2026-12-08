// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { homeFaqTexts } from '@/lib/marketing-facts';
import { marketingFromPrice } from '@/lib/pricing-caps';

describe('homeFaqTexts', () => {
  it('fills {price} the way the homepage does, so the site search never shows the placeholder', () => {
    const items = { free: { q: 'Is it free?', a: 'Paid plans start at {price} a month.' } };
    for (const locale of ['cs', 'sk', 'en', 'de']) {
      const [free] = homeFaqTexts(locale, items);
      assert.equal(free!.a, `Paid plans start at ${marketingFromPrice(locale)} a month.`);
      assert.doesNotMatch(free!.a, /\{price\}/);
    }
  });
});
