// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { market as at } from './at';
import { market as ch } from './ch';
import { market as de } from './de';
import { market as li } from './li';
import { market as lu } from './lu';
import { market as nl } from './nl';
import type { CompetitorMarket, MarketText } from './types';

const MARKETS: Record<string, CompetitorMarket> = { DE: de, AT: at, CH: ch, LI: li, LU: lu, NL: nl };
/** Countries whose own language is among our locales, with the `local` text expected. */
const HAS_LOCAL = new Set(['DE', 'AT', 'CH', 'LI', 'LU', 'NL']);

/** Every MarketText in a market, with a path for the failure message. */
function texts(m: CompetitorMarket): [string, MarketText][] {
  const out: [string, MarketText][] = [];
  for (const b of m.brands) {
    out.push([`${b.key}.lead`, b.page.lead]);
    b.page.suitsUs.forEach((x, i) => out.push([`${b.key}.suitsUs[${i}]`, x]));
    b.page.suitsThem.forEach((x, i) => out.push([`${b.key}.suitsThem[${i}]`, x]));
    b.page.switchSteps.forEach((x, i) => out.push([`${b.key}.switchSteps[${i}]`, x]));
  }
  for (const r of m.rows) {
    out.push([`rows.${r.key}.label`, r.label]);
    for (const [k, c] of Object.entries(r.cells)) out.push([`rows.${r.key}.${k}`, c]);
  }
  (m.notes ?? []).forEach((x, i) => out.push([`notes[${i}]`, x]));
  return out;
}

for (const [cc, m] of Object.entries(MARKETS)) {
  describe(`competitor market ${cc}`, () => {
    it('has the right country, date and brand count', () => {
      assert.equal(m.country, cc);
      assert.equal(m.comparedAt, '2026-12');
      assert.ok(m.brands.length >= 3 && m.brands.length <= 5, `${m.brands.length} brands`);
      assert.ok(!m.brands.some((b) => b.key === 'billanta'), 'billanta needs no brand entry');
    });

    it('uses unique slug keys with at least one source each', () => {
      const keys = m.brands.map((b) => b.key);
      assert.equal(new Set(keys).size, keys.length);
      for (const b of m.brands) {
        assert.match(b.key, /^[a-z0-9-]+$/);
        assert.ok(b.sources.length > 0, `${b.key} has no source`);
        for (const url of [b.pricingUrl, ...b.sources]) assert.match(url, /^https:\/\//);
        assert.ok(b.page.suitsUs.length >= 3 && b.page.suitsUs.length <= 4, `${b.key} suitsUs`);
        assert.ok(b.page.suitsThem.length >= 2 && b.page.suitsThem.length <= 3, `${b.key} suitsThem`);
        assert.ok(b.page.switchSteps.length > 0, `${b.key} switchSteps`);
      }
    });

    it('has a cell for every brand in every row, and only known keys in good', () => {
      const expected = ['billanta', ...m.brands.map((b) => b.key)].sort();
      const rowKeys = m.rows.map((r) => r.key);
      assert.equal(new Set(rowKeys).size, rowKeys.length);
      for (const r of m.rows) {
        assert.deepEqual(Object.keys(r.cells).sort(), expected, `row ${r.key}`);
        for (const g of r.good) assert.ok(expected.includes(g), `row ${r.key} good ${g}`);
      }
    });

    it('fills the Billanta entry price at runtime', () => {
      const entry = m.rows.find((r) => r.key === 'entry');
      assert.ok(entry);
      const cell = entry.cells.billanta;
      assert.ok(cell);
      for (const text of Object.values(cell)) assert.match(text, /\{price\}/);
    });

    it('has non-empty texts in every language, and no em dashes', () => {
      for (const [path, x] of texts(m)) {
        for (const lang of ['en', 'cs', 'sk'] as const) {
          assert.ok(x[lang]?.trim(), `${path}.${lang} is empty`);
        }
        if (HAS_LOCAL.has(cc)) assert.ok(x.local?.trim(), `${path}.local is empty`);
        for (const v of Object.values(x)) assert.ok(!v.includes('—'), `${path} has an em dash`);
      }
    });
  });
}

describe('Liechtenstein reuses the Swiss comparison', () => {
  it('has the same brands and prices, without the ESTV VAT row', () => {
    assert.deepEqual(
      li.brands.map((b) => [b.key, b.pricingUrl]),
      ch.brands.map((b) => [b.key, b.pricingUrl])
    );
    assert.equal(li.currency, 'CHF');
    assert.ok(!li.rows.some((r) => r.key === 'vat'));
    assert.deepEqual(
      li.rows.find((r) => r.key === 'entry'),
      ch.rows.find((r) => r.key === 'entry')
    );
  });
});
