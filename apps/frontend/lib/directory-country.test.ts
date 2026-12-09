// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { countryParam, groupBySection, hasTownPages, sectionList, sectionOf } from './directory-country';

const OPEN = ['CZ', 'SK', 'DE', 'AT', 'PL'];

describe('directory country sections', () => {
  it('keeps Czechia and Slovakia in one section, every other country in its own', () => {
    assert.equal(sectionOf('SK'), 'CZ');
    assert.equal(sectionOf('cz'), 'CZ');
    assert.equal(sectionOf(' de '), 'DE');
  });

  it('groups listings by section in their original order', () => {
    const items = [
      { id: 1, country: 'DE' },
      { id: 2, country: 'SK' },
      { id: 3, country: 'CZ' },
      { id: 4, country: 'de' }
    ];
    const grouped = groupBySection(items);
    assert.deepEqual(Object.keys(grouped).sort(), ['CZ', 'DE']);
    assert.deepEqual(grouped.CZ!.map((i) => i.id), [2, 3]);
    assert.deepEqual(grouped.DE!.map((i) => i.id), [1, 4]);
  });

  it('accepts only an open country as ?country=, mapping Slovakia to its section', () => {
    assert.equal(countryParam('de', OPEN), 'DE');
    assert.equal(countryParam('SK', OPEN), 'CZ');
    assert.equal(countryParam('FR', OPEN), undefined);
    assert.equal(countryParam('DEU', OPEN), undefined);
    assert.equal(countryParam(['DE'], OPEN), undefined);
    assert.equal(countryParam(undefined, OPEN), undefined);
  });

  it('lists Czechia and Slovakia first, then the rest by name, without a Slovak link', () => {
    const names = { CZ: 'Česko a Slovensko', DE: 'Německo', AT: 'Rakousko', PL: 'Polsko' };
    assert.deepEqual(sectionList(OPEN, names, 'cs'), ['CZ', 'DE', 'PL', 'AT']);
  });

  it('gives town pages to Czech and Slovak companies only', () => {
    assert.equal(hasTownPages('CZ'), true);
    assert.equal(hasTownPages(' sk'), true);
    assert.equal(hasTownPages('DE'), false);
    assert.equal(hasTownPages(null), false);
  });
});
