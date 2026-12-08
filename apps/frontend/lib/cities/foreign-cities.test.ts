// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';

// LOCALES is fixed when i18n/locales.ts loads, so the switches are set first
// and the modules imported after: German on, French off.
process.env.NEXT_PUBLIC_EXTRA_LOCALES = 'de';
process.env.EXTRA_COUNTRIES = 'DE,AT,CH,US,CA,GB,JP,NZ';
process.env.NEXT_PUBLIC_SITE_URL = 'https://example.test';

type Mod = typeof import('./foreign-cities');
let m: Mod;
let data: typeof import('./foreign-cities.data');
before(async () => {
  m = await import('./foreign-cities');
  data = await import('./foreign-cities.data');
});

const OPEN = ['DE', 'AT', 'CH', 'US', 'CA', 'GB', 'JP', 'NZ'];
const DAY = '2026-12-08';
const city = (cc: string, slug: string) => {
  const c = m.getForeignCity(cc, slug);
  assert.ok(c, `${cc}/${slug} on file`);
  return c;
};
const sitemapUrls = (open: readonly string[], date = DAY) => new Set(m.foreignCitySitemapEntries(open, date).map((e) => e.url));
const url = (c: { cc: string; slug: string }, locale: string) => `https://example.test/${locale}${m.cityPath(c as never)}`;

describe('foreign city data', () => {
  it('has unique slugs per country, only cities over 100,000 and no Québec', () => {
    const seen = new Set<string>();
    for (const c of data.FOREIGN_CITIES) {
      const key = `${c.cc}/${c.slug}`;
      assert.ok(!seen.has(key), `duplicate ${key}`);
      seen.add(key);
      assert.ok(c.pop > 100_000, `${key} population`);
      assert.match(c.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/, key);
      assert.notEqual(c.region, 'CA-QC', key);
      assert.ok(!['CZ', 'SK'].includes(c.cc), key);
    }
  });
});

describe('route predicate and sitemap', () => {
  it('lists exactly the indexed cities, each once, in its own language only', () => {
    const entries = m.foreignCitySitemapEntries(OPEN, DAY);
    const urls = new Set(entries.map((e) => e.url));
    assert.equal(urls.size, entries.length);
    for (const c of data.FOREIGN_CITIES) {
      const indexed = m.isIndexedForeignCity(c, OPEN, DAY);
      const loc = m.cityLocale(c);
      assert.equal(urls.has(url(c, loc ?? '?')), indexed, `${c.cc}/${c.slug}`);
      if (indexed) assert.ok(m.cityFacts(c, DAY).length >= m.MIN_LOCAL_FACTS, `${c.cc}/${c.slug} facts`);
    }
    for (const e of entries) {
      assert.deepEqual(Object.keys(e.alternates.languages).sort(), [new URL(e.url).pathname.split('/')[1]!, 'x-default'].sort());
    }
  });

  it('indexes the German cities (Hebesatz plus Land holidays) in German', () => {
    const muc = city('DE', 'muenchen');
    assert.equal(m.cityLocale(muc), 'de');
    assert.ok(m.isIndexedForeignCity(muc, OPEN, DAY));
    const facts = m.cityFacts(muc, DAY);
    assert.ok(facts.some((f) => f.id === 'hebesatz' && f.value.includes('490')), JSON.stringify(facts));
    assert.ok(sitemapUrls(OPEN).has('https://example.test/de/invoicing-in/de/muenchen'));
    assert.equal(data.FOREIGN_CITIES.filter((c) => c.cc === 'DE').every((c) => m.isIndexedForeignCity(c, OPEN, DAY)), true);
  });

  it('serves Austrian cities without facts, but keeps them out of the index', () => {
    const wien = city('AT', 'wien');
    assert.ok(m.isServedForeignCity(wien, OPEN));
    assert.equal(m.isIndexedForeignCity(wien, OPEN, DAY), false);
    assert.ok(!sitemapUrls(OPEN).has(url(wien, 'de')));
  });

  it('drops a closed country from both the route and the sitemap', () => {
    const muc = city('DE', 'muenchen');
    const closed = OPEN.filter((c) => c !== 'DE');
    assert.equal(m.isServedForeignCity(muc, closed), false);
    assert.equal(m.isIndexedForeignCity(muc, closed, DAY), false);
    assert.ok(![...sitemapUrls(closed)].some((u) => u.includes('/invoicing-in/de/')));
  });

  it('needs at least two facts, one of them about the city alone', () => {
    const fact = (scope: 'city' | 'region') => ({ id: scope, scope, label: 'x', value: 'y' });
    assert.equal(m.hasEnoughLocalFacts([fact('city')]), false);
    assert.equal(m.hasEnoughLocalFacts([fact('region'), fact('region'), fact('region')]), false);
    assert.equal(m.hasEnoughLocalFacts([fact('city'), fact('region')]), true);
  });

  it('serves cities with region facts only, but keeps them out of the index', () => {
    // Austin has three checked facts, all about Texas: every Texan city would show the same page.
    const austin = city('US', 'austin');
    assert.equal(m.cityFacts(austin, DAY).length, 3);
    assert.ok(m.isServedForeignCity(austin, OPEN));
    assert.equal(m.isIndexedForeignCity(austin, OPEN, DAY), false);
    const urls = sitemapUrls(OPEN);
    for (const cc of ['US', 'CA', 'CH', 'GB']) {
      const cities = data.FOREIGN_CITIES.filter((c) => c.cc === cc && m.isServedForeignCity(c, OPEN));
      assert.ok(cities.length > 0, cc);
      assert.ok(cities.every((c) => !m.isIndexedForeignCity(c, OPEN, DAY)), cc);
      assert.ok(![...urls].some((u) => u.includes(`/invoicing-in/${cc.toLowerCase()}/`)), cc);
    }
  });

  it('serves nothing for an open country without a module, or a city whose language is off', () => {
    const tokyo = data.FOREIGN_CITIES.find((c) => c.cc === 'JP')!;
    assert.equal(m.isServedForeignCity(tokyo, OPEN), false);
    // New Zealand is open and its language (English) is on; only the missing module keeps Auckland out.
    assert.equal(m.cityLocale(city('NZ', 'auckland')), 'en');
    assert.equal(m.isServedForeignCity(city('NZ', 'auckland'), OPEN), false);
    // Geneva is French; French is switched off in this run, Zürich (German) is not.
    assert.equal(m.cityLocale(city('CH', 'geneve')), 'fr');
    assert.equal(m.isServedForeignCity(city('CH', 'geneve'), OPEN), false);
    assert.ok(m.isServedForeignCity(city('CH', 'zuerich'), OPEN));
  });

  it('shows the rate and the agency for a US state without sales tax', () => {
    const ids = m.cityFacts(city('US', 'portland'), DAY).map((f) => f.id);
    assert.deepEqual(ids, ['state-rate', 'agency']);
  });

  it('gives Canadian cities the provincial tax and where to file', () => {
    const halifax = city('CA', 'halifax');
    const tax = m.cityFacts(halifax, DAY).find((f) => f.id === 'sales-tax');
    assert.match(tax!.value, /14.*HST/);
    const calgary = m.cityFacts(city('CA', 'calgary'), DAY).find((f) => f.id === 'sales-tax');
    assert.match(calgary!.value, /no provincial sales tax/);
  });

  it('drops the UK income tax bands once the tax year on file has ended', () => {
    const london = city('GB', 'london');
    assert.deepEqual(m.cityFacts(london, '2027-04-05').map((f) => f.id), ['bank-holidays', 'income-tax']);
    assert.deepEqual(m.cityFacts(london, '2027-04-06').map((f) => f.id), ['bank-holidays']);
    assert.deepEqual(m.cityFacts(city('GB', 'belfast'), '2027-04-06').map((f) => f.id), ['bank-holidays', 'xi-vat']);
  });

  it('suggests nearby cities from the same country and language only', () => {
    const near = m.nearbyCities(city('DE', 'koeln'), 3, OPEN);
    assert.equal(near.length, 3);
    assert.ok(near.every((c) => c.cc === 'DE'));
    assert.ok(near.some((c) => c.slug === 'leverkusen' || c.slug === 'bonn'));
  });
});
