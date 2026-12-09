// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { CATALOG, catalogFor, marketplaceOrder, type CatalogAvailability } from './integration-catalog';

const ALL: CatalogAvailability = { psd2: true, psd2Countries: ['CZ', 'SK', 'PL', 'DE'], marketplaces: { allegro: true, kaufland: true, emag: true }, chatBots: true };
const ids = (country: string, a: CatalogAvailability = ALL) => catalogFor(country, a).map((i) => i.id);

describe('catalogFor', () => {
  it('puts the company country first, then items for anywhere, then other markets', () => {
    const ro = ids('RO');
    assert.equal(ro[0], 'emag');
    // Fio and the Czech accounting exports are for CZ / SK: after everything that works anywhere.
    assert.ok(ro.indexOf('fio') > ro.indexOf('backup'));
    assert.ok(ro.indexOf('accounting') > ro.indexOf('assistant'));
    const cz = ids('CZ');
    assert.deepEqual(cz.slice(0, 5), ['fio', 'allegro', 'kaufland', 'creatorPayouts', 'accounting']);
    assert.ok(cz.indexOf('emag') > cz.indexOf('backup'));
  });

  it('keeps the catalogue order inside a band', () => {
    const anywhere = catalogFor('CZ', ALL).filter((i) => !i.countries).map((i) => i.id);
    assert.deepEqual(anywhere, CATALOG.filter((i) => !i.countries).map((i) => i.id));
  });

  it('drops marketplaces the server has no credentials for', () => {
    const list = ids('PL', { ...ALL, marketplaces: { allegro: false, kaufland: true, emag: false } });
    assert.ok(!list.includes('allegro'));
    assert.ok(!list.includes('emag'));
    assert.ok(list.includes('kaufland'));
  });

  it('shows PSD2 only when configured and in the country', () => {
    assert.ok(ids('CZ').includes('psd2'));
    assert.ok(!ids('CZ', { ...ALL, psd2: false }).includes('psd2'));
    assert.ok(!ids('US').includes('psd2'));
  });

  it('marks the chat bots as coming while they are off', () => {
    const off = catalogFor('CZ', { ...ALL, chatBots: false }).find((i) => i.id === 'chatBots');
    const on = catalogFor('CZ', ALL).find((i) => i.id === 'chatBots');
    assert.equal(off?.coming, true);
    assert.equal(on?.coming, false);
    assert.equal(catalogFor('CZ', { ...ALL, chatBots: false }).filter((i) => i.coming).length, 1);
  });

  it('has a description and steps for every item in cs, sk and en', () => {
    for (const locale of ['cs', 'sk', 'en']) {
      const messages = JSON.parse(readFileSync(new URL(`../messages/${locale}.json`, import.meta.url), 'utf8'));
      const items = messages.settings.integrationsHub.apps.items;
      for (const item of CATALOG) {
        assert.equal(typeof items[item.id]?.title, 'string', `${locale}: ${item.id}.title`);
        assert.equal(typeof items[item.id]?.description, 'string', `${locale}: ${item.id}.description`);
        assert.equal(typeof items[item.id]?.steps, 'string', `${locale}: ${item.id}.steps`);
      }
    }
  });
});

describe('marketplaceOrder', () => {
  it('lists the country own marketplaces first', () => {
    assert.deepEqual(marketplaceOrder(['allegro', 'kaufland', 'emag'], 'RO'), ['emag', 'allegro', 'kaufland']);
    assert.deepEqual(marketplaceOrder(['allegro', 'kaufland', 'emag'], 'DE'), ['kaufland', 'allegro', 'emag']);
    assert.deepEqual(marketplaceOrder(['allegro', 'kaufland', 'emag'], 'PL'), ['allegro', 'kaufland', 'emag']);
    assert.deepEqual(marketplaceOrder(['allegro', 'kaufland', 'emag'], 'US'), ['allegro', 'kaufland', 'emag']);
  });
});

describe('assistant abilities', () => {
  it('lists the same switches as the backend, in the same order', () => {
    const list = (text: string) => (/ASSISTANT_ABILITIES = \[([^\]]*)\]/.exec(text)?.[1] ?? '').match(/(?<=["'])[a-z_]+(?=["'])/g);
    const backend = readFileSync(new URL('../../backend/src/mcp/assistant-abilities.ts', import.meta.url), 'utf8');
    const frontend = readFileSync(new URL('../app/[locale]/(dashboard)/settings/integrations/assistant/abilities.ts', import.meta.url), 'utf8');
    assert.ok(list(backend)?.length);
    assert.deepEqual(list(frontend), list(backend));
  });
});
