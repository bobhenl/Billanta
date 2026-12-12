// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { contrastOnWhite } from '@faktur/cz-compliance';
import { DEFAULT_LOOK, guestStyleOf, lookFrom, parseHexInput, printedAccent } from './invoice-look';

describe('invoice look', () => {
  it('reads a stored look back, defaulting whatever it does not know', () => {
    assert.deepEqual(lookFrom(undefined), DEFAULT_LOOK);
    assert.deepEqual(lookFrom({ template: 'bold', font: 'mono', accent: '#7C3AED' }), { template: 'bold', font: 'mono', accent: '#7c3aed' });
    assert.deepEqual(lookFrom({ template: 'fancy', font: 'comic', accent: 'red' }), DEFAULT_LOOK);
  });

  it('sends no style for the default look, so old bodies stay unchanged', () => {
    assert.equal(guestStyleOf(DEFAULT_LOOK), undefined);
    assert.deepEqual(guestStyleOf({ ...DEFAULT_LOOK, accent: '#0d9488' }), { ...DEFAULT_LOOK, accent: '#0d9488' });
    assert.equal(guestStyleOf({ ...DEFAULT_LOOK, template: 'minimal' })?.template, 'minimal');
  });

  it('takes a hex colour typed with or without #, short or long', () => {
    assert.equal(parseHexInput('#1A2B3C'), '#1a2b3c');
    assert.equal(parseHexInput(' 1a2b3c '), '#1a2b3c');
    assert.equal(parseHexInput('#abc'), '#aabbcc');
    for (const bad of ['', '#12', '#12345', 'blue', '#1234567', '#ggg']) assert.equal(parseHexInput(bad), null, bad);
  });

  it('darkens a custom colour too pale to read on white and says so; presets and dark colours stay', () => {
    const pale = printedAccent('#fde68a');
    assert.equal(pale.adjusted, true);
    assert.ok(contrastOnWhite(pale.color) >= 3, pale.color);
    assert.deepEqual(printedAccent('#7c3aed'), { color: '#7c3aed', adjusted: false });
    assert.deepEqual(printedAccent('#0d9488'), { color: '#0d9488', adjusted: false });
  });
});
