// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { before, describe, it } from 'node:test';

// Read when the modules load, so set first. KR is open but not on sale (no business-buyer rule),
// the extra plan currencies are on so the US is charged in dollars and Japan, whose yen is not
// chargeable, in euros: three different price outcomes.
process.env.EXTRA_COUNTRIES = 'US,DE,JP,KR,GB';
process.env.NEXT_PUBLIC_PLAN_EXTRA_CURRENCIES = '1';
process.env.NEXT_PUBLIC_SITE_URL = 'https://example.test';

type Mod = typeof import('./country-home');
let m: Mod;
let cz: typeof import('@faktur/cz-compliance');
let landing: string[];
const msgs: Record<string, any> = {};
before(async () => {
  m = await import('./country-home');
  cz = await import('@faktur/cz-compliance');
  landing = (await import('./open-countries')).landingCountries();
  for (const l of ['en', 'cs', 'sk']) msgs[l] = JSON.parse(readFileSync(new URL(`../messages/${l}.json`, import.meta.url), 'utf8'));
});

const DAY = '2026-12-09';
/** ICU-free fill-in, enough for the plain `{x}` placeholders of these strings. */
const fill = (s: string, v: Record<string, unknown>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? `{${k}}`));
const meta = (code: string, locale: string) => {
  const t = msgs[locale].countryLanding;
  const meta = m.countryHomeMetaVars(code, locale, msgs[locale].taxNames, msgs[locale].countrySample.taxFallback, DAY);
  assert.ok(meta, `${code} has a page`);
  const v = meta.vars;
  return { title: fill(t.metaTitle, v), description: fill(t[meta.descriptionKey], v), v };
};
// Czech and Slovak rules or names, in the three languages the page is written in.
const HOME_MARKET = /czech|slovak|česk|slovensk|čes|ARES|IČO|DIČ|Kč|CZK/i;

describe('country home facts', () => {
  it('opens every country of the test as a page', () => {
    assert.deepEqual([...landing].sort(), ['DE', 'GB', 'JP', 'KR', 'US']);
  });

  it('gives the US, Germany and Japan their own tax, register, currency and price', () => {
    const us = meta('US', 'en').v;
    const de = meta('DE', 'en').v;
    const jp = meta('JP', 'en').v;
    assert.deepEqual([us.tax, de.tax, jp.tax], ['sales tax', 'VAT (Umsatzsteuer)', 'consumption tax']);
    // Czech and Slovak sentences get the declined local name, never the English one alone.
    assert.ok(meta('US', 'cs').description.includes('sazbami daně z prodeje (sales tax)'), meta('US', 'cs').description);
    assert.ok(meta('JP', 'sk').description.includes('sadzbami dane zo spotreby (consumption tax)'), meta('JP', 'sk').description);
    assert.deepEqual([us.currency, de.currency, jp.currency], ['USD', 'EUR', 'JPY']);
    assert.deepEqual(['US', 'DE', 'JP'].map(m.countryLookupRegistry), ['US', 'DE', 'JP']);
    const price = ['US', 'DE', 'JP'].map((c) => m.countryHomePrice(c, 'en'));
    assert.deepEqual(price.map((p) => p.currency), ['USD', 'EUR', 'EUR']);
    assert.match(price[0]!.price, /\$/);
    assert.match(price[1]!.price, /€/);
    assert.ok(price.every((p) => p.onSale));
  });

  it('quotes no price where paid plans are not on sale', () => {
    assert.equal(m.countryHomePrice('KR', 'en').onSale, false);
    const { description, v } = meta('KR', 'en');
    assert.ok(!description.includes(v.price), description);
    assert.ok(meta('US', 'en').description.includes(m.countryHomePrice('US', 'en').price));
  });

  it('links the competitor comparison only where one exists', () => {
    assert.equal(m.countryComparePath('US'), '/compare/us');
    assert.equal(m.countryComparePath('KR'), null);
  });
});

describe('country home metadata', () => {
  it('has a unique title and description per country and locale', () => {
    const titles = new Set<string>();
    const descriptions = new Set<string>();
    for (const code of landing) {
      for (const locale of ['en', 'cs', 'sk']) {
        const { title, description, v } = meta(code, locale);
        assert.doesNotMatch(title + description, /\{\w+\}/, `${code}/${locale} placeholder left`);
        assert.ok(title.includes(v.country) && description.includes(v.country), `${code}/${locale} names the country`);
        titles.add(title);
        descriptions.add(description);
      }
    }
    assert.equal(titles.size, landing.length * 3);
    assert.equal(descriptions.size, landing.length * 3);
  });

  it('is built from the country and locale only, not the visitor variant', () => {
    const page = readFileSync(new URL('../app/[locale]/[marketCountry]/(marketing)/invoicing-in/[country]/page.tsx', import.meta.url), 'utf8');
    const body = page.slice(page.indexOf('export async function generateMetadata'), page.indexOf('export default')).replace(/\/\/.*$/gm, '');
    assert.ok(body.includes('countryHomeMetaVars(') && body.includes('t(descriptionKey'), 'metadata uses the shared builder');
    assert.doesNotMatch(body, /marketCountry|cookies\(|headers\(/);
  });

  it('says nothing about Czech or Slovak rules on a foreign country page', () => {
    for (const locale of ['en', 'cs', 'sk']) {
      const strings = JSON.stringify([msgs[locale].countryLanding, msgs[locale].countrySample]);
      assert.doesNotMatch(strings, HOME_MARKET, `${locale} page strings`);
      for (const code of landing) {
        const { title, description } = meta(code, locale);
        assert.doesNotMatch(title + description, HOME_MARKET, `${code}/${locale} metadata`);
        const sample = cz.countryInvoiceSample(code, DAY, locale as 'en' | 'cs' | 'sk');
        assert.doesNotMatch(JSON.stringify(sample), HOME_MARKET, `${code}/${locale} pack data`);
      }
    }
  });
});

describe('country home sitemap', () => {
  it('lists every open country with its pack date, hreflang across locales and nothing closed', () => {
    const entries = m.countryHomeSitemapEntries();
    const byUrl = new Map(entries.map((e) => [e.url, e]));
    for (const code of landing) {
      const path = `/invoicing-in/${code.toLowerCase()}`;
      const e = byUrl.get(`https://example.test/en${path}`);
      assert.ok(e, `${code} listed`);
      assert.equal(e.lastModified, cz.countryPack(code)!.verifiedAt);
      assert.equal(e.priority, 0.7);
      for (const [lang, url] of Object.entries(e.alternates.languages)) {
        assert.equal(url, `https://example.test/${lang === 'x-default' ? 'cs' : lang}${path}`);
      }
      assert.ok(byUrl.has(`https://example.test/cs${path}`) && byUrl.has(`https://example.test/sk${path}`));
    }
    assert.ok(!entries.some((e) => e.url.endsWith('/invoicing-in/fr')), 'closed country left out');
    const hub = byUrl.get('https://example.test/en/invoicing-in');
    assert.equal(hub?.lastModified, landing.map((c) => cz.countryPack(c)!.verifiedAt).sort().at(-1));
  });
});
