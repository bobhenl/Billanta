// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { guideFaq, lowerFirst } from '@/lib/template-faq';
import { REMINDERS, TEMPLATES } from '@/lib/public-tools';

const msgs = ['cs', 'sk', 'en'].map((l) => JSON.parse(readFileSync(new URL(`../messages/${l}.json`, import.meta.url), 'utf8')));

describe('lowerFirst', () => {
  it('lowercases a plain first word and keeps an acronym', () => {
    assert.equal(lowerFirst('A note that you are not a VAT payer', 'en'), 'a note that you are not a VAT payer');
    assert.equal(lowerFirst('Údaj „prenesenie daňovej povinnosti“', 'sk'), 'údaj „prenesenie daňovej povinnosti“');
    assert.equal(lowerFirst('DIČ dodavatele', 'cs'), 'DIČ dodavatele');
    assert.equal(lowerFirst('IČ DPH dodávateľa', 'sk'), 'IČ DPH dodávateľa');
  });
});

describe('guideFaq', () => {
  it('answers from the page texts, in order', () => {
    const faq = guideFaq(
      { when: 'When?', fields: 'What?', mistakes: 'Mistakes?' },
      { when: ['One.', 'Two.'], fields: [{ name: 'Number' }, { name: 'VAT ID' }], pitfalls: ['Do not.', 'Never.'] },
      (list) => `Covers: ${list}.`,
      'en'
    );
    assert.deepEqual(faq, [
      { q: 'When?', a: 'One. Two.' },
      { q: 'What?', a: 'Covers: number; VAT ID.' },
      { q: 'Mistakes?', a: 'Do not. Never.' }
    ]);
  });

  it('has questions for every template and letter in cs, sk and en', () => {
    for (const messages of msgs) {
      for (const x of TEMPLATES) assert.ok(messages.pageFaq.invoiceTemplate.items[x.key]?.mistakes, x.key);
      for (const x of REMINDERS) assert.ok(messages.pageFaq.paymentReminder.items[x.key]?.mistakes, x.key);
    }
  });
});
