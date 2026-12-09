// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { before, describe, it } from 'node:test';

let m: typeof import('./pack-labels');
let cz: typeof import('@faktur/cz-compliance');
let createTranslator: typeof import('next-intl').createTranslator;
let taxValues: typeof import('./tax-names').taxValues;
const msgs: Record<string, any> = {};
before(async () => {
  m = await import('./pack-labels');
  cz = await import('@faktur/cz-compliance');
  ({ createTranslator } = await import('next-intl'));
  ({ taxValues } = await import('./tax-names'));
  for (const l of ['en', 'cs', 'sk']) msgs[l] = JSON.parse(readFileSync(new URL(`../messages/${l}.json`, import.meta.url), 'utf8'));
});

/** Every country with an "Invoicing in" page (landingCountries with everything open). */
const LANDING = ['AT', 'AU', 'CA', 'CH', 'CY', 'DE', 'DK', 'EE', 'FI', 'GB', 'HK', 'IE', 'JP', 'KR', 'LI', 'LT', 'LU', 'LV', 'MT', 'NL', 'NZ', 'SE', 'SG', 'TH', 'US'];
const YEARS = [2025, 2026, 2027];
const NESTED = /\([^)]*\(/;
// Czech and Slovak rules or names (as in country-home.test.ts): none of them belongs on a foreign country's page.
// "DPH" too: a foreign tax is never called by the Czech and Slovak name (lib/tax-names.ts).
const HOME_MARKET = /czech|slovak|česk|slovensk|čes|ARES|IČO|DIČ|DPH|Kč|CZK/i;

const tr = (locale: string, namespace: string) => createTranslator({ locale, messages: msgs[locale], namespace: namespace as never }) as unknown as import('./pack-labels').Translate;
const taxes = (code: string, locale: string) => taxValues(code, locale, msgs[locale].taxNames, msgs[locale].countrySample.taxFallback);
const deadlines = (code: string) => YEARS.flatMap((y) => cz.countryDeadlineList(code, y) ?? []);

describe('pack deadline labels', () => {
  it('has a deadline list for every landing country', () => {
    for (const code of LANDING) assert.ok(deadlines(code).length > 0, code);
  });

  for (const locale of ['cs', 'sk']) {
    it(`renders every landing deadline in ${locale}, not in English`, () => {
      const t = tr(locale, 'packDeadlines');
      const en = tr('en', 'packDeadlines');
      for (const code of LANDING) {
        for (const d of deadlines(code)) {
          const own = m.packDeadlineText(t, locale, code, d, taxes(code, locale));
          const eng = m.packDeadlineText(en, 'en', code, d, taxes(code, 'en'));
          const where = `${code} ${d.kind} ${d.date} (${locale}): ${own.title}`;
          assert.ok(own.translated, where);
          assert.notEqual(own.title, eng.title, where);
          assert.notEqual(own.title, d.title.en, where);
          assert.ok(!NESTED.test(own.title), `nested brackets in ${where}`);
          assert.ok(!HOME_MARKET.test(own.title), where);
          // A note on the pack must reach the page translated; CH/LI say it in the title.
          if (d.appliesTo && !['CH', 'LI'].includes(code)) {
            assert.ok(own.note, `${where}: no note`);
            assert.notEqual(own.note, eng.note, `${where}: note ${own.note}`);
            assert.ok(!HOME_MARKET.test(own.note), `${where}: note ${own.note}`);
          }
          if (own.note) assert.ok(!NESTED.test(own.note), `nested brackets in ${where}: ${own.note}`);
        }
      }
    });

    it(`renders every sample-invoice ID label in ${locale}, not in English`, () => {
      const ts = tr(locale, 'countrySample');
      const tsEn = tr('en', 'countrySample');
      for (const code of LANDING) {
        for (const spec of cz.countryPack(code)!.taxIds) {
          const label = m.packTaxIdLabel(ts, code, spec, taxes(code, locale));
          const where = `${code} ${spec.kind} (${locale}): ${label}`;
          if (spec.kind !== 'other' || spec.term) assert.notEqual(label, m.packTaxIdLabel(tsEn, code, spec, taxes(code, 'en')), where);
          assert.notEqual(label, spec.label.en, where);
          assert.ok(!NESTED.test(label), `nested brackets in ${where}`);
          assert.ok(!HOME_MARKET.test(label), where);
        }
      }
    });
  }

  it('formats one label the same way everywhere', () => {
    const t = tr('cs', 'packDeadlines');
    const ch = deadlines('CH').find((d) => d.kind === 'vat_return_semiannual')!;
    assert.equal(m.packDeadlineText(t, 'cs', 'CH', ch, taxes('CH', 'cs')).title, 'Přiznání k VAT (MWST-Abrechnung), pololetně – metoda paušální sazby (Saldosteuersatz)');
    const de = deadlines('DE').find((d) => d.kind === 'annual_returns')!;
    assert.equal(m.packDeadlineText(t, 'cs', 'DE', de, taxes('DE', 'cs')).title, `Roční daňová přiznání (Steuererklärungen) za rok ${Number(de.date.slice(0, 4)) - 1} – bez daňového poradce`);
    const li = cz.countryPack('LI')!.taxIds.find((s) => s.term === 'register')!;
    assert.equal(m.packTaxIdLabel(tr('cs', 'countrySample'), 'LI', li, taxes('LI', 'cs')), 'Číslo v obchodním rejstříku (Handelsregisternummer)');
  });

  it('flattens brackets inside a native ID name, so they never nest', () => {
    const spec = { kind: 'tax' as const, label: { en: 'Tax number (personal)', de: 'Steuernummer (persönlich)' } };
    assert.equal(m.packTaxIdLabel(tr('cs', 'countrySample'), 'DE', spec, taxes('DE', 'cs')), 'Daňové číslo (Steuernummer, persönlich)');
  });

  it('keeps the pack title for a kind without a label', () => {
    const t = tr('cs', 'packDeadlines');
    const d = { kind: 'no_such_kind', date: '2026-01-10', title: { en: 'Something' } };
    assert.deepEqual(m.packDeadlineText(t, 'cs', 'DE', d, taxes('DE', 'cs')), { title: 'Something', translated: false });
  });

  it('has the same message keys in cs, sk and en, every one translated', () => {
    const leaves = (o: any, p = ''): [string, string][] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? leaves(v, `${p}${k}.`) : [[`${p}${k}`, v as string]]));
    for (const ns of [(x: any) => x.packDeadlines, (x: any) => x.countrySample.idTerms]) {
      const en = new Map(leaves(ns(msgs.en)));
      for (const l of ['cs', 'sk']) {
        const own = new Map(leaves(ns(msgs[l])));
        assert.deepEqual([...own.keys()].sort(), [...en.keys()].sort(), l);
        for (const [k, v] of own) assert.notEqual(v, en.get(k), `${l} ${k} is the English text`);
      }
    }
  });
});
