// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { aiExampleFor, aiPromptExample } from './ai-examples';

describe('AI prompt example by country', () => {
  it('gives an Irish company an Irish customer, the VAT number and VIES', () => {
    const ie = aiPromptExample('IE', 'en');
    assert.equal(ie.idLabel, 'VAT number');
    assert.match(ie.idValue, /^IE/);
    assert.equal(ie.tax, 'VAT');
    assert.equal(ie.check, 'vies');
    assert.equal(ie.price, '150');
    assert.notEqual(ie.customer, 'Müller GmbH');
  });

  it('gives a German company the USt-IdNr. in German', () => {
    const de = aiPromptExample('DE', 'de');
    assert.equal(de.idLabel, 'USt-IdNr.');
    assert.match(de.idValue, /^DE\d{9}$/);
    assert.equal(de.check, 'vies');
  });

  it('gives a Japanese company a Japanese customer, 登録番号, consumption tax and yen-sized prices', () => {
    const ja = aiPromptExample('JP', 'ja');
    assert.equal(ja.idLabel, '登録番号');
    assert.match(ja.idValue, /^T\d{13}$/);
    assert.equal(ja.tax, '消費税');
    assert.notEqual(ja.check, 'vies');
    assert.equal(ja.price, '24,000');
    assert.match(ja.customer, /会社/);
    // The English UI keeps the Japanese company but names the ID in English.
    assert.equal(aiPromptExample('JP', 'en').idLabel, 'Invoice registration number');
  });

  it('uses the sales-tax ID of a US company and never VIES', () => {
    const us = aiPromptExample('US', 'en');
    assert.equal(us.idLabel, 'EIN');
    assert.notEqual(us.check, 'vies');
  });
});

describe('aiExampleFor (settings and guest form examples)', () => {
  it('keeps the Czech and Slovak texts for CZ / SK and gives everyone else their own customer and ID', () => {
    assert.equal(aiExampleFor('CZ', 'cs'), null);
    assert.equal(aiExampleFor('sk', 'sk'), null);
    assert.match(aiExampleFor('IE', 'en')!.idValue, /^IE/);
    assert.match(aiExampleFor('DE', 'en')!.idValue, /^DE/);
    assert.equal(aiExampleFor('JP', 'ja')!.idLabel, '登録番号');
    for (const c of ['IE', 'DE', 'JP']) assert.doesNotMatch(aiExampleFor(c, 'en')!.customer, /Novák/);
  });
});
