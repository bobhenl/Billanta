// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { blogCountryPages, blogCountryParam, blogCountryPath, isOwnPost, postCountry, postsForCountry, splitBlogPosts } from '@/lib/blog-country';

const posts = [
  { slug: 'cz-1', country: 'CZ' },
  { slug: 'all-1', country: null },
  { slug: 'de-1', country: 'DE' },
  { slug: 'sk-1', country: 'SK' },
  { slug: 'cz-2', country: 'CZ' },
  { slug: 'us-1', country: 'US' },
  { slug: 'us-2', country: 'US' },
  { slug: 'us-3', country: 'US' }
];
const slugs = (list: { slug: string }[]) => list.map((p) => p.slug);

describe('blog posts by country', () => {
  it('reads a missing country (older backend) as the locale country, and keeps null as everywhere', () => {
    assert.equal(postCountry({}, 'sk'), 'SK');
    assert.equal(postCountry({}, 'cs'), 'CZ');
    assert.equal(postCountry({}, 'en'), 'CZ');
    assert.equal(postCountry({ country: null }, 'sk'), null);
    assert.equal(postCountry({ country: 'DE' }, 'cs'), 'DE');
  });

  it('counts general posts and the own country as own, and CZ and SK as one market', () => {
    assert.equal(isOwnPost(null, 'AU'), true);
    assert.equal(isOwnPost('AU', 'AU'), true);
    assert.equal(isOwnPost('CZ', 'AU'), false);
    assert.equal(isOwnPost('SK', 'CZ'), true);
    assert.equal(isOwnPost('CZ', 'SK'), true);
    assert.equal(isOwnPost('DE', 'CZ'), false);
  });

  it('lists a German visitor\'s posts and links the other countries by size', () => {
    const { own, others } = splitBlogPosts(posts, 'DE', 'en');
    assert.deepEqual(slugs(own), ['all-1', 'de-1']);
    // Most posts first (US before CZ), then by code.
    assert.deepEqual(others, [
      { country: 'US', count: 3 },
      { country: 'CZ', count: 2 },
      { country: 'SK', count: 1 }
    ]);
  });

  it('keeps every Czech and Slovak post in place for a Czech visitor', () => {
    const { own, others } = splitBlogPosts(posts, 'CZ', 'cs');
    assert.deepEqual(slugs(own), ['cz-1', 'all-1', 'sk-1', 'cz-2']);
    assert.deepEqual(others.map((o) => o.country), ['US', 'DE']);
  });

  it('lists a country page with that country\'s posts and the general ones apart', () => {
    const { country, general } = postsForCountry(posts, 'CZ', 'cs');
    assert.deepEqual(slugs(country), ['cz-1', 'cz-2']);
    assert.deepEqual(slugs(general), ['all-1']);
  });

  it('makes a country page per language with its own posts, dated by its newest post or general post', () => {
    const pages = blogCountryPages([
      { locale: 'cs', country: 'CZ', updatedAt: '2026-01-01T00:00:00Z' },
      { locale: 'cs', country: 'CZ', updatedAt: '2026-03-01T00:00:00Z' },
      { locale: 'cs', country: null, updatedAt: '2026-05-01T00:00:00Z' },
      { locale: 'en', country: 'DE', updatedAt: '2026-02-01T00:00:00Z' },
      { locale: 'en', country: null, updatedAt: '2026-01-15T00:00:00Z' },
      { locale: 'sk', updatedAt: '2026-04-01T00:00:00Z' }
    ]);
    assert.deepEqual(pages, [
      { country: 'CZ', locale: 'cs', lastModified: '2026-05-01T00:00:00Z' },
      { country: 'DE', locale: 'en', lastModified: '2026-02-01T00:00:00Z' },
      { country: 'SK', locale: 'sk', lastModified: '2026-04-01T00:00:00Z' }
    ]);
  });

  it('builds and reads the country path', () => {
    assert.equal(blogCountryPath('DE'), '/blog/in/de');
    assert.equal(blogCountryParam('de'), 'DE');
    assert.equal(blogCountryParam('DE'), null);
    assert.equal(blogCountryParam('deu'), null);
  });
});
