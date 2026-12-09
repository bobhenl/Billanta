// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { describe, it } from 'node:test';
import { COUNTRY_PACKS, countryPack, defaultCountryFor } from '@faktur/cz-compliance';
import { LOCALE_INFO } from '@/i18n/locales';
import {
  MARKETING_SECTIONS,
  PACK_LANGUAGES,
  fitsLocale,
  marketDefaultCountry,
  marketRewrite,
  openMarketCountries,
  stripMarketSegment
} from '@/lib/market-variant';
import { openPackCountries } from '@/lib/open-countries';

const LOCALES = ['cs', 'sk', 'en', 'de', 'nl'];
const ALL = openMarketCountries('all');

describe('pack data copied for the edge runtime', () => {
  it('lists the languages of every pack', () => {
    const fromPacks = Object.fromEntries(
      Object.keys(COUNTRY_PACKS).map((code) => [code, [...new Set(countryPack(code)!.locales.map((l) => l.toLowerCase().split('-')[0]!))]])
    );
    assert.deepEqual({ ...PACK_LANGUAGES }, fromPacks);
  });

  it('opens the same countries as openPackCountries', () => {
    const saved = process.env.EXTRA_COUNTRIES;
    try {
      for (const extra of [undefined, '', 'all', 'DE,PL', 'de, us ,XX', 'GB']) {
        if (extra === undefined) delete process.env.EXTRA_COUNTRIES;
        else process.env.EXTRA_COUNTRIES = extra;
        assert.deepEqual(openMarketCountries(extra), ['CZ', 'SK', ...openPackCountries()], `EXTRA_COUNTRIES=${extra}`);
      }
    } finally {
      if (saved === undefined) delete process.env.EXTRA_COUNTRIES;
      else process.env.EXTRA_COUNTRIES = saved;
    }
  });
});

describe('marketDefaultCountry', () => {
  it('matches cz-compliance for every language but English', () => {
    for (const locale of Object.keys(LOCALE_INFO).filter((l) => l !== 'en')) {
      for (const countries of [ALL, ['CZ', 'SK'], ['CZ', 'SK', 'AT', 'GB'], ['CZ', 'SK', 'BE', 'LU']]) {
        assert.equal(marketDefaultCountry(locale, countries), defaultCountryFor(locale, countries), `${locale} of ${countries.join(',')}`);
      }
    }
  });

  it('opens English on the United States, where crawlers come from', () => {
    assert.equal(marketDefaultCountry('en', ALL), 'US');
    assert.equal(marketDefaultCountry('en', ['CZ', 'SK', 'GB', 'IE']), 'GB');
    assert.equal(marketDefaultCountry('en', ['CZ', 'SK', 'DE']), 'CZ');
  });
});

describe('fitsLocale', () => {
  it('lets the CDN country decide only where people read the language', () => {
    assert.equal(fitsLocale('cs', 'CZ'), true);
    assert.equal(fitsLocale('cs', 'SK'), false);
    assert.equal(fitsLocale('cs', 'US'), false);
    assert.equal(fitsLocale('sk', 'SK'), true);
    assert.equal(fitsLocale('sk', 'CZ'), false);
    for (const c of ['DE', 'AT', 'CH', 'LI', 'LU']) assert.equal(fitsLocale('de', c), true, c);
    for (const c of ['US', 'NL', 'CZ', 'FR']) assert.equal(fitsLocale('de', c), false, c);
    for (const c of ['NL', 'BE']) assert.equal(fitsLocale('nl', c), true, c);
    assert.equal(fitsLocale('nl', 'DE'), false);
    for (const c of ['US', 'DE', 'CZ', 'SK', 'JP']) assert.equal(fitsLocale('en', c), true, c);
  });
});

describe('marketRewrite', () => {
  const req = (pathname: string, more: { cookie?: string; header?: string } = {}) =>
    marketRewrite({ pathname, locales: LOCALES, extra: 'all', ...more });

  it('serves a crawler from the US each language in its own country', () => {
    assert.deepEqual(req('/cs', { header: 'US' }), { pathname: '/cs/CZ', country: 'CZ' });
    assert.deepEqual(req('/sk/pricing', { header: 'US' }), { pathname: '/sk/SK/pricing', country: 'SK' });
    assert.deepEqual(req('/de/features/qr-payments', { header: 'US' }), { pathname: '/de/DE/features/qr-payments', country: 'DE' });
    assert.deepEqual(req('/en/pricing', { header: 'US' }), { pathname: '/en/US/pricing', country: 'US' });
  });

  it('follows the CDN country when it fits the language', () => {
    assert.deepEqual(req('/en/pricing', { header: 'DE' }), { pathname: '/en/DE/pricing', country: 'DE' });
    assert.deepEqual(req('/de/pricing', { header: 'AT' }), { pathname: '/de/AT/pricing', country: 'AT' });
    assert.deepEqual(req('/de/pricing', { header: 'FR' })?.country, 'DE');
    assert.deepEqual(req('/en', { header: 'XX' })?.country, 'US');
  });

  it('puts the visitor’s own pick first, whatever the language', () => {
    assert.deepEqual(req('/cs/pricing', { cookie: 'DE', header: 'US' }), { pathname: '/cs/DE/pricing', country: 'DE' });
    assert.deepEqual(req('/en', { cookie: 'sk', header: 'US' })?.country, 'SK');
    // A country this deployment does not serve is ignored.
    assert.deepEqual(marketRewrite({ pathname: '/en', locales: LOCALES, extra: 'GB', cookie: 'DE', header: 'US' })?.country, 'GB');
  });

  it('leaves every path outside the public site alone', () => {
    for (const path of ['/', '/xx/pricing', '/en/dashboard', '/en/login', '/en/i/abc', '/en/partners/go/fakturoid', '/en/US/pricing']) {
      assert.equal(req(path, { header: 'US' }), null, path);
    }
    assert.deepEqual(req('/en/partners', { header: 'US' })?.pathname, '/en/US/partners');
  });

  it('lists exactly the folders of the public site', () => {
    const dir = new URL('../app/[locale]/[marketCountry]/(marketing)/', import.meta.url);
    const folders = readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    assert.deepEqual([...MARKETING_SECTIONS].sort(), folders);
  });
});

describe('stripMarketSegment', () => {
  it('turns the internal path back into the public one', () => {
    assert.equal(stripMarketSegment('/US/pricing'), '/pricing');
    assert.equal(stripMarketSegment('/CZ'), '/');
    assert.equal(stripMarketSegment('/pricing'), '/pricing');
    assert.equal(stripMarketSegment('/'), '/');
    assert.equal(stripMarketSegment('/invoicing-in/DE'), '/invoicing-in/DE');
  });
});
