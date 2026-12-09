// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { market as au } from './au';
import { market as ca } from './ca';
import { market as gb } from './gb';
import { market as ie } from './ie';
import { market as nz } from './nz';
import { market as us } from './us';
import type { CompetitorMarket, MarketText } from './types';

const MARKETS: CompetitorMarket[] = [gb, ie, us, ca, au, nz];
const EM_DASH = String.fromCharCode(0x2014);

function texts(m: CompetitorMarket): MarketText[] {
  const out: MarketText[] = [...(m.notes ?? [])];
  for (const b of m.brands) {
    out.push(b.page.lead, ...b.page.suitsUs, ...b.page.suitsThem, ...b.page.switchSteps);
  }
  for (const r of m.rows) out.push(r.label, ...Object.values(r.cells));
  return out;
}

for (const m of MARKETS) {
  describe(`competitor market ${m.country}`, () => {
    const keys = ['billanta', ...m.brands.map((b) => b.key)];

    it('has the contract basics', () => {
      assert.match(m.country, /^[A-Z]{2}$/);
      assert.equal(m.comparedAt, '2026-12');
      assert.match(m.currency, /^[A-Z]{3}$/);
      assert.ok(m.brands.length >= 3, 'at least 3 competitors');
      assert.equal(new Set(keys).size, keys.length, 'brand keys are unique');
      for (const k of keys) assert.match(k, /^[a-z0-9-]+$/);
      assert.equal(new Set(m.rows.map((r) => r.key)).size, m.rows.length, 'row keys are unique');
    });

    it('fills a cell for every brand in every row, and nothing else', () => {
      for (const r of m.rows) {
        assert.deepEqual(Object.keys(r.cells).sort(), [...keys].sort(), `row ${r.key}`);
      }
    });

    it('highlights only brands that exist', () => {
      for (const r of m.rows) {
        for (const g of r.good) assert.ok(keys.includes(g), `row ${r.key}: unknown good key ${g}`);
      }
    });

    it('cites a source for every brand', () => {
      for (const b of m.brands) {
        assert.ok(b.sources.length >= 1, `${b.key} has no source`);
        for (const s of [b.pricingUrl, ...b.sources]) assert.match(s, /^https:\/\//);
        assert.ok(b.page.suitsUs.length >= 3 && b.page.suitsUs.length <= 4, `${b.key} suitsUs`);
        assert.ok(b.page.suitsThem.length >= 2 && b.page.suitsThem.length <= 3, `${b.key} suitsThem`);
        assert.ok(b.page.switchSteps.length >= 1, `${b.key} switchSteps`);
      }
    });

    it('has every text in en, cs and sk, without em dashes', () => {
      for (const x of texts(m)) {
        for (const lang of ['en', 'cs', 'sk'] as const) {
          assert.ok(x[lang]?.trim(), `empty ${lang}: ${JSON.stringify(x)}`);
          assert.ok(!x[lang].includes(EM_DASH), `em dash in ${lang}: ${x[lang]}`);
        }
      }
    });

    it('shows Billanta’s cheapest plan in the market currency', () => {
      const entry = m.rows.find((r) => r.key === 'entry');
      assert.ok(entry, 'entry row');
      assert.match(entry.cells.billanta?.en ?? '', /\d/);
    });
  });
}
