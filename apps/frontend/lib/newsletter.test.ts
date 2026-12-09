// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { LEGACY_NEWSLETTER_TOPICS, newsletterTopicsFor, topicsForCountry } from './newsletter';

const topics = (country: string) => newsletterTopicsFor(country, 'en').map((o) => o.topic);

describe('newsletterTopicsFor', () => {
  it('keeps the four Czech / Slovak topics for CZ and SK', () => {
    assert.deepEqual(topics('CZ'), [...LEGACY_NEWSLETTER_TOPICS]);
    assert.deepEqual(topics('SK'), [...LEGACY_NEWSLETTER_TOPICS]);
    assert.ok(newsletterTopicsFor('CZ', 'cs').every((o) => !o.pack));
  });

  it('never offers the Slovak 2027 mandate to a pack country', () => {
    for (const c of ['DE', 'US', 'AU', 'LI', 'GB']) assert.ok(!topics(c).includes('sk_einvoicing'), c);
  });

  it('names the tax the way the pack does', () => {
    assert.equal(newsletterTopicsFor('AU', 'en').find((o) => o.topic === 'tax_rates')?.tax, 'GST');
    assert.equal(newsletterTopicsFor('DE', 'de').find((o) => o.topic === 'tax_rates')?.tax, 'Umsatzsteuer (USt.)');
  });

  it('offers thresholds only where the pack has one', () => {
    assert.ok(topics('AU').includes('limits')); // registration threshold
    assert.ok(topics('DE').includes('limits')); // Kleinunternehmer
    assert.ok(!topics('US').includes('limits'));
  });

  it("offers e-invoicing only for a country with its own mandate", () => {
    assert.ok(topics('DE').includes('einvoicing'));
    assert.ok(!topics('US').includes('einvoicing'));
    assert.ok(!topics('LI').includes('einvoicing'));
  });

  it('has no tax topic for a country without an indirect tax', () => {
    assert.deepEqual(topics('HK'), ['deadlines']);
  });
});

describe('topicsForCountry', () => {
  it('drops topics the new country does not offer', () => {
    assert.deepEqual(topicsForCountry(['tax_rates', 'sk_einvoicing'], newsletterTopicsFor('DE', 'en')), ['tax_rates']);
  });
  it('falls back to every offered topic when nothing is left', () => {
    assert.deepEqual(topicsForCountry(['sk_einvoicing'], newsletterTopicsFor('US', 'en')), topics('US'));
  });
});
