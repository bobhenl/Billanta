// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { NOTE_KEYS, PROFESSIONS, UNITS, getProfession, professionPrefill, type InvoiceLanguage } from '@/lib/profession-presets';

const dir = new URL('../messages/', import.meta.url);
const hub = (l: string) => JSON.parse(readFileSync(new URL(`${l}.json`, dir), 'utf8')).tools.guides.items.professions;
const LOCALES = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
const LANGS: InvoiceLanguage[] = ['cs', 'sk', 'en'];

describe('profession presets', () => {
  it('has unique slugs that are safe as anchors and query values', () => {
    const slugs = PROFESSIONS.map((p) => p.slug);
    assert.equal(new Set(slugs).size, slugs.length);
    for (const s of slugs) assert.match(s, /^[a-z0-9-]+$/);
    assert.ok(PROFESSIONS.length >= 15);
  });

  it('gives every profession a prefill the guest invoice API accepts, in every language', () => {
    // The limits of guest-invoices.service.ts: description 1..500, unit up to 20, 1..50 items.
    for (const p of PROFESSIONS)
      for (const lang of ['cs', 'sk', 'en', 'de', 'ja']) {
        const items = professionPrefill(p.slug, lang);
        assert.ok(items && items.length >= 1 && items.length <= 50, `${p.slug} ${lang}`);
        for (const i of items) {
          assert.ok(i.description.trim().length >= 1 && i.description.length <= 500, `${p.slug} ${lang}`);
          assert.ok(i.unit.length >= 1 && i.unit.length <= 20, `${p.slug} ${lang}`);
          assert.ok(Number(i.quantity) > 0);
        }
      }
  });

  it('writes the items in the invoice language and English for any other', () => {
    assert.deepEqual(professionPrefill('builder', 'cs')?.[0], { description: 'Zednické práce', quantity: '1', unit: 'm²' });
    assert.deepEqual(professionPrefill('builder', 'sk')?.[0], { description: 'Murárske práce', quantity: '1', unit: 'm²' });
    assert.deepEqual(professionPrefill('it-developer', 'en')?.[0], { description: 'Software development', quantity: '1', unit: 'h' });
    assert.deepEqual(professionPrefill('it-developer', 'de'), professionPrefill('it-developer', 'en'));
    assert.equal(professionPrefill('it-developer', 'sk')?.[0]?.unit, 'hod');
  });

  it('ignores an unknown or missing slug', () => {
    for (const s of ['nope', '', null, undefined, 'constructor', '__proto__']) {
      assert.equal(professionPrefill(s, 'cs'), null);
      assert.equal(getProfession(s), undefined);
    }
  });

  it('shows on the guide the same items and units the button fills in', () => {
    for (const lang of LANGS) {
      const t = hub(lang);
      assert.deepEqual(t.units, UNITS[lang], lang);
      for (const p of PROFESSIONS) assert.deepEqual(t.list[p.slug].items, p.items.map((i) => i.text[lang]), `${lang} ${p.slug}`);
    }
  });

  it('has a name, items, a deposit line and a text for every note in every locale', () => {
    for (const l of LOCALES) {
      const t = hub(l);
      for (const p of PROFESSIONS) {
        const e = t.list[p.slug];
        assert.ok(e?.name && e.deposit, `${l} ${p.slug}`);
        assert.equal(e.items.length, p.items.length, `${l} ${p.slug}`);
        for (const k of p.notes) {
          assert.ok(t.noteTitles[k], `${l} ${k}`);
          assert.ok(Object.values(t.notes[k] ?? {}).some(Boolean), `${l} ${k}`);
        }
      }
      for (const k of NOTE_KEYS) assert.ok(t.noteTitles[k], `${l} ${k}`);
      for (const u of Object.keys(UNITS.en)) assert.ok(t.units[u], `${l} ${u}`);
      assert.match(t.rules.cz, /\{rates\}/, l);
      assert.match(t.rules.sk, /\{rates\}/, l);
    }
  });

  it('keeps Czech law out of the notes for other countries', () => {
    for (const l of LOCALES) {
      const t = hub(l);
      for (const k of NOTE_KEYS) {
        const text = [t.notes[k].intl, t.notes[k].all].filter(Boolean).join(' ');
        assert.doesNotMatch(text, /ZDPH|ZoDPH|EET|eKas|e-kas|CZ-CPA|§|IČO|DIČ|Kč/, `${l} ${k}`);
      }
      assert.doesNotMatch(t.rules.intl, /ZDPH|ZoDPH|EET|§|Kč|\{rates\}/, l);
    }
  });
});
