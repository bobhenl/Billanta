// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { indexedRoutes, PAGES, paletteCountryTerms, paletteKeywordKey, paletteKeywords, SECTIONS } from './palette-index';

const SETTINGS = join(process.cwd(), 'app', '[locale]', '(dashboard)', 'settings');
/** Settings folders that are no page of their own. */
const MOVED: Record<string, string> = {
  'payout-imports': '/bank/payouts',
  'api-keys': '/settings/integrations/api-keys',
  'connected-apps': '/settings/integrations'
};

const messagesOf = (locale: string) => {
  const root = JSON.parse(readFileSync(join(process.cwd(), 'messages', `${locale}.json`), 'utf8'));
  const lookup = (key: string): unknown => key.split('.').reduce<unknown>((node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined), root);
  return { has: (key: string) => typeof lookup(key) === 'string', get: (key: string) => String(lookup(key)) };
};

describe('palette index', () => {
  it('opens every settings page', () => {
    const routes = indexedRoutes();
    const pages = readdirSync(SETTINGS, { withFileTypes: true })
      .filter((d) => d.isDirectory() && readdirSync(join(SETTINGS, d.name)).includes('page.tsx'))
      .map((d) => d.name);
    assert.ok(pages.length > 20);
    const missing = pages.map((dir) => MOVED[dir] ?? `/settings/${dir}`).filter((route) => !routes.has(route));
    assert.deepEqual(missing, []);
    assert.ok(routes.has('/settings'));
  });

  it('labels every entry with a message that exists in cs, sk and en', () => {
    for (const locale of ['cs', 'sk', 'en']) {
      const m = messagesOf(locale);
      for (const e of [...PAGES, ...SECTIONS]) assert.ok(m.has(e.label), `${locale}: ${e.label}`);
    }
  });

  it('hides EET outside Czechia by its own section', () => {
    const eet = PAGES.find((e) => e.key === 'eet');
    assert.ok(eet && [eet.section].flat().includes('czEet'));
  });

  it('finds the statement upload under Bank', () => {
    assert.ok(SECTIONS.some((e) => e.key === 'bankStatement' && e.href === '/bank'));
  });
});

describe('palette keywords by country', () => {
  it('reads the neutral keyword list abroad, the Czech one at home', () => {
    assert.equal(paletteKeywordKey('company', 'CZ'), 'palette.keywords.company');
    assert.equal(paletteKeywordKey('company', 'DE'), 'palette.keywords.companyGeneric');
    assert.equal(paletteKeywordKey('team', 'DE'), 'palette.keywords.team');
    for (const locale of ['cs', 'sk', 'en']) {
      const m = messagesOf(locale);
      for (const key of ['company', 'import', 'bankConnections', 'exchangeRate', 'exportData', 'modules', 'invoiceDefaults']) {
        assert.ok(m.has(paletteKeywordKey(key, 'AU')), `${locale}: ${key}Generic`);
      }
    }
  });

  it("finds the company page by the country's own tax words", () => {
    assert.match(paletteCountryTerms('company', 'AU'), /ABN/);
    assert.match(paletteCountryTerms('company', 'AU'), /GST/);
    assert.match(paletteCountryTerms('company', 'DE'), /USt-IdNr\./);
    assert.match(paletteCountryTerms('company', 'DE'), /Umsatzsteuer/);
    assert.equal(paletteCountryTerms('company', 'CZ'), '');
    assert.equal(paletteCountryTerms('team', 'DE'), '');
  });

  it('builds the full keyword text', () => {
    const en = messagesOf('en');
    const au = paletteKeywords('company', 'AU', en);
    assert.match(au, /ABN/);
    assert.doesNotMatch(au, /\bico\b/);
    assert.match(paletteKeywords('company', 'CZ', en), /\bico\b/);
    // The import is found by a competitor's name; the hub row abroad names no Czech app.
    assert.match(paletteKeywords('import', 'AU', en), /MYOB/);
    assert.doesNotMatch(paletteKeywords('import', 'AU', en), /Fakturoid/);
    // A page outside /settings keeps its hub description (payouts moved under Bank).
    assert.match(paletteKeywords('payoutImports', 'DE', en), /Paddle/);
    assert.doesNotMatch(paletteKeywords('payoutImports', 'DE', en), /Herohero, Forendors/);
  });
});
