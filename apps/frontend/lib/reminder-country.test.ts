// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { neutralLetterKey, reminderCurrencies, usesLocalLetters } from './reminder-country';

const msgs = Object.fromEntries(['cs', 'sk', 'en'].map((l) => [l, JSON.parse(readFileSync(new URL(`../messages/${l}.json`, import.meta.url), 'utf8'))]));
// Czech / Slovak law and money that must not reach a visitor from another country.
const LOCAL_LAW = /statutory|zákonn|ČNB|NBS|Czech|Slovak|česk|slovensk|repo|\b8 perc|\b8 procent|\b9 perc|1[  ,.]?200|\b40 eur|\bECB\b|Kč|CZK|IČO|§|zákon[ií]k|Obchodn|občansk/i;
const KINDS = ['reminder', 'demand'] as const;
const TONES = ['polite', 'firm'] as const;
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('payment reminders by country', () => {
  it('keeps the Czech and Slovak letters for Czechia and Slovakia only', () => {
    assert.equal(usesLocalLetters('CZ'), true);
    assert.equal(usesLocalLetters('sk'), true);
    for (const c of ['AU', 'US', 'DE', 'LI', 'AT']) assert.equal(usesLocalLetters(c), false, c);
  });

  it('replaces every letter that cites the law, and only those', () => {
    assert.equal(neutralLetterKey('reminder', 'polite'), null);
    assert.equal(neutralLetterKey('reminder', 'firm'), 'reminderFirm');
    assert.equal(neutralLetterKey('demand', 'polite'), 'demandPolite');
    assert.equal(neutralLetterKey('demand', 'firm'), 'demandFirm');
  });

  it('offers CZK to Czechia and Slovakia only, the home currency first', () => {
    assert.deepEqual(reminderCurrencies('CZ'), ['CZK', 'EUR']);
    assert.deepEqual(reminderCurrencies('SK'), ['EUR', 'CZK']);
    assert.deepEqual(reminderCurrencies('AU'), ['AUD', 'EUR', 'USD']);
    assert.deepEqual(reminderCurrencies('DE'), ['EUR', 'USD']);
    assert.deepEqual(reminderCurrencies('US'), ['USD', 'EUR']);
  });

  for (const lang of ['cs', 'sk', 'en']) {
    it(`gives a visitor from elsewhere letters without Czech / Slovak law (${lang})`, () => {
      const g = msgs[lang].reminderGenerator.letter;
      const n = msgs[lang].countryAware.reminders.letter;
      for (const kind of KINDS)
        for (const tone of TONES) {
          const key = neutralLetterKey(kind, tone);
          const letter = key ? n[key] : g[kind][tone];
          assert.ok(letter, `${kind}.${tone}`);
          const text = [letter.greeting, ...letter.body].join('\n');
          assert.doesNotMatch(text, LOCAL_LAW, `${kind}.${tone}`);
          // Same fields filled in as the page language's letter.
          assert.deepEqual(placeholders(text), placeholders([g[kind][tone].greeting, ...g[kind][tone].body].join('\n')), `${kind}.${tone}`);
        }
    });

    it(`has neutral texts and placeholders for the reminder pages (${lang})`, () => {
      const r = msgs[lang].countryAware.reminders;
      for (const kind of KINDS) {
        const item = r.items[kind];
        const text = JSON.stringify([item.when, item.fields, item.pitfalls]);
        assert.ok(item.when.length && item.fields.length && item.pitfalls.length, kind);
        assert.doesNotMatch(text, LOCAL_LAW, kind);
        assert.ok(item.fields.every((f: { name: string; text: string; rule?: string }) => f.name && f.text && !f.rule), kind);
      }
      assert.doesNotMatch(`${r.creditorPh} ${r.debtorPh}`, LOCAL_LAW);
    });
  }

  it('has the same reminder and template keys in cs, sk and en, without em dashes', () => {
    const shape = (v: unknown): unknown =>
      Array.isArray(v) ? v.map(shape) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v;
    for (const ns of [(m: any) => m.countryAware.reminders, (m: any) => m.countryTemplates]) {
      const en = shape(ns(msgs.en));
      for (const lang of ['cs', 'sk']) assert.deepEqual(shape(ns(msgs[lang])), en, lang);
      for (const lang of ['cs', 'sk', 'en']) assert.doesNotMatch(JSON.stringify(ns(msgs[lang])), /—/, lang);
    }
  });
});
