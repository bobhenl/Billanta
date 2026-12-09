// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CompetitorMarket, MarketText } from './types';
import { market as se } from './se';
import { market as dk } from './dk';
import { market as fi } from './fi';
import { market as ee } from './ee';
import { market as lv } from './lv';
import { market as lt } from './lt';
import { market as cy } from './cy';
import { market as mt } from './mt';
import { market as hk } from './hk';
import { market as sg } from './sg';
import { market as jp } from './jp';

/** The country's own locale, where we have one; the rest have en/cs/sk only. */
const MARKETS: [CompetitorMarket, string | null][] = [
  [se, 'sv'],
  [dk, 'da'],
  [fi, 'fi'],
  [ee, 'et'],
  [lv, 'lv'],
  [lt, 'lt'],
  [cy, null],
  [mt, null],
  [hk, null],
  [sg, null],
  [jp, 'ja']
];
const COUNTRIES = ['SE', 'DK', 'FI', 'EE', 'LV', 'LT', 'CY', 'MT', 'HK', 'SG', 'JP'];

function texts(m: CompetitorMarket): [string, MarketText][] {
  const out: [string, MarketText][] = [];
  for (const b of m.brands) {
    out.push([`${b.key}.lead`, b.page.lead]);
    for (const k of ['suitsUs', 'suitsThem', 'switchSteps'] as const) b.page[k].forEach((x, i) => out.push([`${b.key}.${k}.${i}`, x]));
  }
  for (const r of m.rows) {
    out.push([`row.${r.key}.label`, r.label]);
    for (const [k, c] of Object.entries(r.cells)) out.push([`row.${r.key}.${k}`, c]);
  }
  (m.notes ?? []).forEach((n, i) => out.push([`note.${i}`, n]));
  return out;
}

describe('north competitor markets', () => {
  it('cover every country of the group once', () => {
    assert.deepEqual(
      MARKETS.map(([m]) => m.country),
      COUNTRIES
    );
  });

  for (const [m, local] of MARKETS) {
    describe(m.country, () => {
      it('has the contract header', () => {
        assert.equal(m.comparedAt, '2026-12');
        assert.match(m.currency, /^[A-Z]{3}$/);
        assert.ok(m.brands.length >= 2 && m.brands.length <= 5, `${m.brands.length} brands`);
      });

      it('has unique slug keys, none of them billanta, each with a source', () => {
        const keys = m.brands.map((b) => b.key);
        assert.equal(new Set(keys).size, keys.length);
        for (const b of m.brands) {
          assert.match(b.key, /^[a-z0-9]+(-[a-z0-9]+)*$/);
          assert.notEqual(b.key, 'billanta');
          assert.ok(b.name.trim());
          assert.match(b.pricingUrl, /^https:\/\//);
          assert.ok(b.sources.length >= 1, `${b.key} has no source`);
          for (const s of b.sources) assert.match(s, /^https:\/\//, `${b.key}: ${s}`);
          assert.ok(b.page.suitsUs.length >= 3 && b.page.suitsUs.length <= 4, `${b.key} suitsUs`);
          assert.ok(b.page.suitsThem.length >= 2 && b.page.suitsThem.length <= 3, `${b.key} suitsThem`);
          assert.ok(b.page.switchSteps.length >= 1, `${b.key} switchSteps`);
        }
      });

      it('fills a cell for every brand, billanta included, and highlights known brands only', () => {
        const columns = ['billanta', ...m.brands.map((b) => b.key)];
        const rowKeys = m.rows.map((r) => r.key);
        assert.equal(new Set(rowKeys).size, rowKeys.length);
        for (const r of m.rows) {
          assert.deepEqual(Object.keys(r.cells).sort(), [...columns].sort(), `row ${r.key}`);
          for (const g of r.good) assert.ok(columns.includes(g), `row ${r.key}: good ${g}`);
        }
      });

      it('has every text in en, cs and sk, and in the local language where there is one', () => {
        for (const [where, x] of texts(m)) {
          for (const lang of ['en', 'cs', 'sk'] as const) assert.ok(x[lang]?.trim(), `${where}.${lang} empty`);
          if (local) assert.ok(x.local?.trim(), `${where}.local (${local}) empty`);
          else assert.equal(x.local, undefined, `${where}.local set without a locale`);
        }
      });

      it('uses no em dash', () => {
        const json = JSON.stringify(m);
        assert.ok(!json.includes('—'), 'em dash found');
      });
    });
  }
});
