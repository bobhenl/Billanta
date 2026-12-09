// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { brandScope, comparedPages, COMPARED_COUNTRIES, compareLocaleFor } from './competitors';

describe('competitor scope by country', () => {
  it('compares Czech and Slovak apps only', () => {
    assert.deepEqual([...COMPARED_COUNTRIES], ['CZ', 'SK']);
  });

  it('scopes each app to the markets whose price list we read', () => {
    assert.deepEqual(brandScope('fakturoid'), {
      countries: ['CZ', 'SK'],
      international: false
    });
    assert.deepEqual(brandScope('vyfakturuj'), {
      countries: ['CZ'],
      international: false
    });
    assert.deepEqual(brandScope('kros'), {
      countries: ['SK'],
      international: false
    });
    // Sold in more countries, but our cells are its Slovak price list.
    assert.deepEqual(brandScope('billdu'), {
      countries: ['SK'],
      international: true
    });
  });

  it('every compared app covers at least one compared country', () => {
    for (const { key } of comparedPages()) assert.ok(brandScope(key).countries.length > 0, key);
  });

  it('links a CZ or SK visitor to their own market’s comparison, anyone else nowhere', () => {
    assert.equal(compareLocaleFor('CZ', 'sk'), 'cs');
    assert.equal(compareLocaleFor('CZ', 'en'), 'en');
    assert.equal(compareLocaleFor('SK', 'cs'), 'sk');
    assert.equal(compareLocaleFor('SK', 'sk'), 'sk');
    assert.equal(compareLocaleFor('IE', 'en'), null);
  });
});
