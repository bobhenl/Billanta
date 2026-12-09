// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { addonCardState, paymentCopyKeys, yearlySaving, yearlySavingAmount } from '@/lib/billing-offer';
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
    // (4.2 - 3.1) * 12 is 13.200000000000001 in floating point.
    assert.equal(yearlySavingAmount({ monthly: 4.2, yearly: 3.1 }), 13.2);
    assert.equal(yearlySavingAmount({ monthly: 28900, yearly: 23900 }), 60000);
    assert.equal(yearlySavingAmount({ monthly: 0, yearly: 0 }), 0);
  });
});

describe('paymentCopyKeys', () => {
  const msgs = Object.fromEntries(['cs', 'sk', 'en'].map((l) => [l, JSON.parse(readFileSync(new URL(`../messages/${l}.json`, import.meta.url), 'utf8'))]));
  const get = (l: string, path: string) => path.split('.').reduce((o, k) => o?.[k], msgs[l]) as unknown;
  // The scanner's terms: Czech and Slovak IDs, registers, taxes, currency and the transfer itself.
  const CZSK = /(\bCzech\w*|\bSlovak\w*|Česk\w*|Slovensk\w*|IČO|\bICO\b|\bARES\b|ISDOC|\bCZK\b|Kč|DPH|živnost\w*|OSVČ|SZČO|převod\w*|prevod\w*|bank transfer|koruna|proforma|zálohov\w*)/i;
  const lines = (legacy: boolean) => {
    const k = paymentCopyKeys(legacy);
    return [
      ...k.pricingNotes.map((key) => `pricing.${key}`),
      ...k.pricingAddonNotes.map((key) => `pricing.${key}`),
      `billing.${k.billingVat}`,
      `billing.${k.addonsBusiness}`,
      `billing.${k.addonsVat}`,
      // The /pricing variants picked for a pack country in its page.tsx.
      ...(legacy ? [] : ['pricing.plans.start.taglinePack', 'pricing.faq.items.1.qOther', 'pricing.faq.items.1.aOther'])
    ];
  };

  it('gives a company outside Czechia and Slovakia no transfer and no Czech or Slovak terms, in cs, sk and en', () => {
    assert.equal(paymentCopyKeys(false).transfer, false);
    for (const l of ['cs', 'sk', 'en']) {
      for (const path of lines(false)) {
        const text = get(l, path);
        assert.equal(typeof text, 'string', `${l} ${path} exists`);
        assert.doesNotMatch(text as string, CZSK, `${l} ${path}`);
      }
    }
  });

  it('keeps the Czech and Slovak lines as they were, transfer included', () => {
    const k = paymentCopyKeys(true);
    assert.equal(k.transfer, true);
    assert.deepEqual(k.pricingNotes, ['trialNote', 'vatNote']);
    assert.ok(k.pricingAddonNotes.includes('addons.notes.payment'));
    assert.equal(k.addonsBusiness, 'addons.terms.business');
    for (const path of lines(true)) assert.equal(typeof get('cs', path), 'string', path);
  });

  it('has the refusal message for a proforma outside Czechia and Slovakia', () => {
    for (const l of ['cs', 'sk', 'en']) assert.equal(typeof get(l, 'billing.errors.bank_transfer_not_offered'), 'string');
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
