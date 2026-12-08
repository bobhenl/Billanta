// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { partnersFallbackUrl } from './partners';

const SITE = 'https://billanta.com';

describe('partnersFallbackUrl', () => {
  it('keeps a routed locale', () => {
    assert.equal(partnersFallbackUrl('sk', SITE).href, 'https://billanta.com/sk/partners');
  });

  it('never leaves the site for a decoded slash or backslash in the locale segment', () => {
    for (const locale of ['/evil.example', '\\evil.example', '/\\evil.example', 'xx']) {
      const url = partnersFallbackUrl(locale, SITE);
      assert.equal(url.origin, SITE, locale);
      assert.equal(url.pathname, '/cs/partners', locale);
    }
  });
});
