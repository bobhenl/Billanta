// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  calculatorIsHomeMarket,
  calculatorsForVisitor,
  guideIsHomeMarket,
  guidesForVisitor,
  sectionTabs,
  sectionTabsFor,
  splitByMarket
} from '@/lib/market-hubs';
import { CALCULATORS, GUIDES, isPublishedIn } from '@/lib/public-tools';
import { sortCountries } from '@/lib/tool-countries';

const slugs = (xs: readonly { slug: string }[]) => xs.map((x) => x.slug);

describe('guides hub', () => {
  it('lists no Czech or Slovak guide first for a US visitor, and keeps them for the fold', () => {
    const { primary, other } = guidesForVisitor('en', 'US');
    assert.ok(primary.length > 0);
    assert.deepEqual(primary.filter(guideIsHomeMarket), []);
    assert.ok(other.length > 0, 'the fixture needs Czech or Slovak guides to fold');
    assert.ok(other.every(guideIsHomeMarket));
    assert.equal(primary.length + other.length, GUIDES.filter((g) => isPublishedIn(g, 'en')).length);
  });

  it('keeps the original order for a Czech or Slovak visitor', () => {
    const all = slugs(GUIDES.filter((g) => isPublishedIn(g, 'en')));
    for (const country of ['CZ', 'SK', null]) {
      const { primary, other } = guidesForVisitor('en', country);
      assert.deepEqual(slugs(primary), all);
      assert.deepEqual(other, []);
    }
  });
});

describe('calculators hub', () => {
  it('lists no Czech or Slovak calculator first for a US visitor', () => {
    const { primary, other } = calculatorsForVisitor('en', 'US');
    assert.ok(primary.length > 0);
    assert.deepEqual(primary.filter(calculatorIsHomeMarket), []);
    assert.ok(other.length > 0);
    assert.equal(primary.length + other.length, CALCULATORS.length);
  });

  it('keeps the original order for a Czech visitor: own locale first, then the Czech-only ones', () => {
    const own = CALCULATORS.filter((c) => isPublishedIn(c, 'en'));
    const czech = CALCULATORS.filter((c) => !isPublishedIn(c, 'en'));
    assert.deepEqual(slugs(calculatorsForVisitor('en', 'CZ').primary), slugs([...own, ...czech]));
  });
});

describe('section tabs', () => {
  for (const kind of ['guides', 'calculators'] as const) {
    it(`${kind}: no Czech or Slovak tab for a US visitor, the overview first`, () => {
      const tabs = sectionTabs(kind, 'en');
      assert.ok(tabs.some((t) => t.homeMarket), 'the fixture needs a Czech or Slovak tab');
      const us = sectionTabsFor(tabs, [], 'US', `/${kind}`);
      assert.equal(us[0]!.href, `/${kind}`);
      assert.deepEqual(us.filter((t) => t.homeMarket), []);
    });

    it(`${kind}: every tab in the original order for a Czech visitor`, () => {
      const tabs = sectionTabs(kind, 'en');
      assert.deepEqual(sectionTabsFor(tabs, [], 'CZ', `/${kind}`), tabs);
    });
  }

  it('keeps the Czech page the visitor is on, and puts their own country pages after the overview', () => {
    const tabs = sectionTabs('guides', 'en');
    const czech = tabs.find((t) => t.homeMarket)!;
    const own = { href: '/guides/crypto-tax/de', slug: 'crypto-tax/de', homeMarket: false, key: 'cryptoDe' };
    const de = sectionTabsFor(tabs, [own], 'DE', czech.href);
    assert.deepEqual(de.filter((t) => t.homeMarket), [czech]);
    assert.equal(de[1], own);
  });
});

describe('splitByMarket', () => {
  it('splits only outside Czechia and Slovakia', () => {
    const items = [1, 2, 3, 4];
    const even = (n: number) => n % 2 === 0;
    assert.deepEqual(splitByMarket(items, even, 'JP'), { primary: [1, 3], other: [2, 4] });
    assert.deepEqual(splitByMarket(items, even, 'SK'), { primary: items, other: [] });
  });
});

describe('sortCountries', () => {
  it('puts CZ and SK first only when asked to', () => {
    const codes = ['DE', 'CZ', 'AT', 'SK'];
    assert.deepEqual(sortCountries(codes, 'en'), ['CZ', 'SK', 'AT', 'DE']);
    assert.deepEqual(sortCountries(codes, 'en', false), ['AT', 'CZ', 'DE', 'SK']);
  });
});
