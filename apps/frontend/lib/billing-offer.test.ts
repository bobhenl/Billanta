// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addonCardState, yearlySaving, yearlySavingAmount } from '@/lib/billing-offer';
import { PLANS } from '@/lib/plans';

const list = (currency: 'CZK' | 'EUR') => PLANS.map((p) => p.price[currency]);

describe('yearlySaving', () => {
  it('reads the real koruna list: Start saves 20 %, Plus and Business 17 %, so "up to 20 %"', () => {
    assert.deepEqual(yearlySaving(list('CZK')), { percent: 20, upTo: true });
  });

  it('rounds down, so the euro list (16.7 %, 16.7 %, 16.7 %) never claims 17 %', () => {
    assert.deepEqual(yearlySaving(list('EUR')), { percent: 16, upTo: false });
  });

  it('works on minor units from the backend as well, and skips free plans', () => {
    assert.deepEqual(yearlySaving([{ monthly: 0, yearly: 0 }, { monthly: 1000, yearly: 750 }]), { percent: 25, upTo: false });
    assert.equal(yearlySaving([{ monthly: 0, yearly: 0 }]), null);
    assert.equal(yearlySaving([{ monthly: 500, yearly: 500 }]), null);
  });
});

describe('yearlySavingAmount', () => {
  it('is twelve times the monthly difference, without float dust', () => {
    assert.equal(yearlySavingAmount({ monthly: 289, yearly: 239 }), 600);
    assert.equal(yearlySavingAmount({ monthly: 11.99, yearly: 9.99 }), 24);
    assert.equal(yearlySavingAmount({ monthly: 28900, yearly: 23900 }), 60000);
    assert.equal(yearlySavingAmount({ monthly: 0, yearly: 0 }), 0);
  });
});

describe('addonCardState', () => {
  const sub = { status: 'active' };
  it('offers card on a paid subscription with a price', () => {
    assert.equal(addonCardState({ cardEnabled: true, subscription: sub, priced: true }), 'ready');
  });
  it('says why card is not there instead of hiding it', () => {
    assert.equal(addonCardState({ cardEnabled: true, subscription: null, priced: true }), 'needs_subscription');
    assert.equal(addonCardState({ cardEnabled: true, subscription: sub, priced: false }), 'not_priced');
    assert.equal(addonCardState({ cardEnabled: true, subscription: { status: 'trialing' }, priced: true }), 'trial');
    assert.equal(addonCardState({ cardEnabled: false, subscription: sub, priced: true }), 'off');
  });
});
