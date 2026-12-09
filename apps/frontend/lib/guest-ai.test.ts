// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { guestAiBody } from './guest-ai';

describe('guestAiBody', () => {
  it("sends the supplier's country and the page language with the text", () => {
    assert.deepEqual(JSON.parse(guestAiBody('invoice Murphy Ltd', true, 'ie', 'en')), { text: 'invoice Murphy Ltd', vatPayer: true, country: 'IE', locale: 'en' });
    assert.deepEqual(JSON.parse(guestAiBody('Rechnung', false, 'DE', 'de')), { text: 'Rechnung', vatPayer: false, country: 'DE', locale: 'de' });
    assert.equal(JSON.parse(guestAiBody('faktura', false, 'CZ', 'cs')).country, 'CZ');
  });
});
