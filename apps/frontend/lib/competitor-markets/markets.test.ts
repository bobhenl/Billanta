// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { comparedPages } from '@/lib/competitors';
import { publicClientMessages } from '@/lib/client-messages';
import { readFileSync } from 'node:fs';
import { loadMarkets, MARKET_COUNTRIES } from './index';
import { createMarketRegistry } from './registry';
import {
  comparisonFor,
  localLocaleOf,
  marketBrandPages,
  marketIndexLocales,
  marketProblems,
  marketText,
  teaserRows
} from './select';
import type { CompetitorMarket, MarketText } from './types';

/** Each language of a text says which one it is, so a wrong pick cannot pass for a right one. */
const tx = (s: string, local = true): MarketText => ({ en: `en ${s}`, cs: `cs ${s}`, sk: `sk ${s}`, ...(local ? { local: `de ${s}` } : {}) });

function fixture(local = true): CompetitorMarket {
  const brand = (key: string, name: string) => ({
    key,
    name,
    pricingUrl: `https://${key}.example/preise`,
    sources: [`https://${key}.example/preise`],
    page: { lead: tx(`${key} lead`, local), suitsUs: [tx('us', local)], suitsThem: [tx('them', local)], switchSteps: [tx('step', local)] }
  });
  const row = (key: string, good: string[]) => ({
    key,
    label: tx(key, local),
    cells: { billanta: tx(`${key} b`, local), alpha: tx(`${key} a`, local), beta: tx(`${key} c`, local) },
    good
  });
  return {
    country: 'AT',
    comparedAt: '2026-12',
    currency: 'EUR',
    brands: [brand('alpha', 'Alpha'), brand('beta', 'Beta')],
    rows: [row('bank', ['billanta']), row('api', ['alpha']), row('free', ['billanta']), row('mobile', ['beta']), row('entry', ['beta'])],
    notes: [tx('note', local)]
  };
}

const everyLocale = () => true;

describe('competitor market registry', () => {
  it('lists, loads and validates registered markets', async () => {
    const registry = createMarketRegistry({ AT: async () => ({ market: fixture() }) });
    assert.deepEqual([...registry.countries], ['AT']);
    assert.ok(registry.has('at'));
    assert.equal(registry.has('DE'), false);
    assert.equal((await registry.load('at'))?.country, 'AT');
    assert.equal(await registry.load('DE'), null);
    assert.equal((await registry.loadAll()).length, 1);
  });

  it('refuses a file registered under the wrong country', async () => {
    const registry = createMarketRegistry({ DE: async () => ({ market: fixture() }) });
    await assert.rejects(registry.load('DE'), /country is AT, registered as DE/);
  });

  it('never registers CZ or SK, which live in lib/competitors.ts', () => {
    const registry = createMarketRegistry({ CZ: async () => ({ market: fixture() }) });
    assert.deepEqual([...registry.countries], []);
  });

  it('every market file in the real registry keeps the contract', async () => {
    // Throws with the file's problems when one does not.
    const markets = await loadMarkets();
    assert.equal(markets.length, MARKET_COUNTRIES.length);
  });

  it('no market text is left with an unfilled placeholder', async () => {
    // The comparison component prints market texts as they are, so a {price} left in a file reaches the page.
    for (const market of await loadMarkets()) {
      const left = JSON.stringify(market).match(/{[a-z]+}/g);
      assert.equal(left, null, market.country + ': ' + left?.join(', '));
    }
  });
  it('a market URL can never be taken for a CZ/SK brand page', () => {
    for (const { key } of comparedPages()) assert.ok(!/^[a-z]{2}$/.test(key), key);
  });
});

describe('market file checks', () => {
  it('passes the fixture', () => {
    assert.deepEqual(marketProblems(fixture(), 'AT'), []);
  });

  it('catches missing cells, unknown brands, duplicate keys and em dashes', () => {
    const m = fixture();
    delete (m.rows[0]!.cells as Record<string, MarketText>).beta;
    m.rows[1]!.good = ['gamma'];
    m.brands.push({ ...m.brands[0]! });
    m.notes = [{ en: 'a — b', cs: 'x', sk: 'y' }];
    const problems = marketProblems(m, 'AT').join('\n');
    assert.match(problems, /row bank has no cell for beta/);
    assert.match(problems, /marks unknown brand gamma good/);
    assert.match(problems, /brand key alpha twice/);
    assert.match(problems, /em dash/);
  });
});

describe('market selection by country', () => {
  it('CZ/SK table, a market file, or the note', () => {
    assert.equal(comparisonFor('CZ', ['AT']), 'czsk');
    assert.equal(comparisonFor('SK', ['AT']), 'czsk');
    assert.equal(comparisonFor('AT', ['AT']), 'market');
    assert.equal(comparisonFor('DE', ['AT']), 'none');
  });
});

describe('market text by locale', () => {
  const text = tx('x');
  const local = localLocaleOf(fixture());

  it('Austria writes `local` in German', () => {
    assert.equal(local, 'de');
  });

  it('the country’s own locale reads `local`', () => {
    assert.equal(marketText(text, 'de', local), 'de x');
  });

  it('cs, sk and en read their own text', () => {
    assert.equal(marketText(text, 'cs', local), 'cs x');
    assert.equal(marketText(text, 'sk', local), 'sk x');
    assert.equal(marketText(text, 'en', local), 'en x');
  });

  it('any other locale reads English, not the country’s language', () => {
    assert.equal(marketText(text, 'pl', local), 'en x');
    assert.equal(marketText(text, 'ja', local), 'en x');
  });

  it('the local locale falls back to English for a text without `local`', () => {
    assert.equal(marketText(tx('y', false), 'de', local), 'en y');
  });

  it('English-speaking countries and an explicit localLocale', () => {
    assert.equal(localLocaleOf({ country: 'IE' }), null);
    assert.equal(localLocaleOf({ country: 'LU' }), 'fr');
    assert.equal(localLocaleOf({ country: 'LU', localLocale: 'de' }), 'de');
  });
});

describe('market indexability', () => {
  it('indexes English and the local locale when every text has it', () => {
    assert.deepEqual(marketIndexLocales(fixture(), everyLocale), ['en', 'de']);
  });

  it('indexes English only when one text lacks `local`', () => {
    const m = fixture();
    m.brands[1]!.page.switchSteps = [tx('step', false)];
    assert.deepEqual(marketIndexLocales(m, everyLocale), ['en']);
  });

  it('never a locale that is off or not indexed yet', () => {
    assert.deepEqual(marketIndexLocales(fixture(), (l) => l !== 'de'), ['en']);
  });

  it('never cs or sk, whose copies are for reading along', () => {
    assert.ok(!marketIndexLocales(fixture(), everyLocale).some((l) => l === 'cs' || l === 'sk'));
  });

  it('an English-speaking market is English only', () => {
    assert.deepEqual(marketIndexLocales({ ...fixture(), country: 'IE' }, everyLocale), ['en']);
  });
});

describe('market brand pages and teaser', () => {
  it('two competitors get pages, one alone does not', () => {
    assert.deepEqual(
      marketBrandPages(fixture()).map((b) => b.key),
      ['alpha', 'beta']
    );
    const one = fixture();
    one.brands = one.brands.slice(0, 1);
    assert.deepEqual(marketBrandPages(one), []);
  });

  it('the teaser takes the CZ/SK teaser rows first, then table order', () => {
    assert.deepEqual(
      teaserRows(fixture()).map((r) => r.key),
      ['free', 'entry', 'bank', 'api']
    );
  });
});

describe('client messages', () => {
  it('the browser gets the country notes and market strings, not the rest of comparePage', () => {
    const en = JSON.parse(readFileSync('messages/en.json', 'utf8'));
    const page = publicClientMessages(en).comparePage as Record<string, unknown>;
    assert.ok(page.countryScope && page.market && page.brand);
    assert.equal(page.brands, undefined);
    assert.ok((publicClientMessages(en).switchPage as Record<string, unknown>).countryScope);
  });
});
