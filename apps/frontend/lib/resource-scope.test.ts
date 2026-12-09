// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CALCULATORS, GUIDES } from '@/lib/public-tools';
import { CALCULATOR_SCOPE, GUIDE_SCOPE, isHomeMarket, isHomeMarketResource } from '@/lib/resource-scope';

describe('resource scope', () => {
  it('has a scope for every calculator and guide, and none for a slug that is gone', () => {
    assert.deepEqual(Object.keys(CALCULATOR_SCOPE).sort(), CALCULATORS.map((c) => c.slug).sort());
    assert.deepEqual(Object.keys(GUIDE_SCOPE).sort(), GUIDES.map((g) => g.slug).sort());
  });

  it('folds away Czech and Slovak tools and keeps the international ones', () => {
    assert.equal(isHomeMarketResource(CALCULATOR_SCOPE, 'flat-tax'), true);
    assert.equal(isHomeMarketResource(CALCULATOR_SCOPE, 'vat'), true);
    assert.equal(isHomeMarketResource(CALCULATOR_SCOPE, 'company-lookup'), false);
    assert.equal(isHomeMarketResource(GUIDE_SCOPE, 'crypto-tax'), false);
    assert.equal(isHomeMarketResource(GUIDE_SCOPE, 'unknown-guide'), true);
  });

  it('treats only CZ and SK as home', () => {
    assert.equal(isHomeMarket('CZ'), true);
    assert.equal(isHomeMarket('SK'), true);
    assert.equal(isHomeMarket('IE'), false);
  });
});
