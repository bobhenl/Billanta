// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PSD2_COUNTRIES } from '@faktur/cz-compliance';
import { bankCopyKey, bankSourcesFor, psd2CardText, psd2ExampleBanks, psd2Reach } from '@/lib/bank-sources';

const live = { available: true, countries: PSD2_COUNTRIES };

describe('psd2ExampleBanks', () => {
  it('names the company country banks, not Czech ones', () => {
    assert.ok(psd2ExampleBanks('DE')?.includes('Sparkasse'));
    assert.ok(!psd2ExampleBanks('DE')?.includes('ČSOB'));
    assert.ok(psd2ExampleBanks('cz')?.includes('Komerční banka'));
  });

  it('lists only countries PSD2 reaches', () => {
    for (const code of ['US', 'AU', 'JP', 'CA', 'GB', 'CH', 'NZ']) assert.equal(psd2ExampleBanks(code), null, code);
    for (const code of PSD2_COUNTRIES) if (psd2ExampleBanks(code)) assert.ok(PSD2_COUNTRIES.includes(code));
  });
});

describe('psd2Reach', () => {
  it('is home for an EEA company, abroad outside the EEA, off without credentials', () => {
    assert.equal(psd2Reach('AT', live), 'home');
    assert.equal(psd2Reach('us', live), 'abroad');
    assert.equal(psd2Reach('JP', live), 'abroad');
    assert.equal(psd2Reach('AT', { available: false, countries: PSD2_COUNTRIES }), 'off');
  });
});

describe('psd2CardText', () => {
  it('warns an uncovered country instead of naming banks', () => {
    assert.equal(psd2CardText('AU', 'abroad'), 'abroad');
    assert.equal(psd2CardText('PL', 'home'), 'examples');
    assert.equal(psd2CardText('LI', 'home'), 'generic');
  });
});

describe('bankSourcesFor', () => {
  const all = { statement: true, payouts: true };
  it('keeps PSD2 for an uncovered country and adds the file uploads', () => {
    assert.deepEqual(bankSourcesFor('US', true, all), ['psd2', 'paypal', 'stripe', 'statement', 'payouts']);
  });

  it('offers Fio to Czech and Slovak companies only', () => {
    assert.ok(bankSourcesFor('SK', true, all).includes('fio'));
    assert.ok(!bankSourcesFor('DE', true, all).includes('fio'));
  });

  it('hides the uploads the member may not use', () => {
    assert.deepEqual(bankSourcesFor('DE', false, { statement: true, payouts: false }), ['paypal', 'stripe', 'statement']);
    assert.ok(!bankSourcesFor('DE', true, { statement: false, payouts: true }).includes('statement'));
  });
});

describe('bankCopyKey', () => {
  it('keeps the variable-symbol text at home and the neutral one abroad', () => {
    assert.equal(bankCopyKey('hint', 'CZ'), 'hint');
    assert.equal(bankCopyKey('hint', 'DE'), 'hintGeneric');
  });
});
