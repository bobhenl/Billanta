// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildLlmsFullTxt, buildLlmsTxt, homeFaq } from '@/lib/llms';
import en from '@/messages/en.json';

/** The lines of one "## " section, up to the next one. */
function sectionOf(text: string, heading: string): string[] {
  const lines = text.split('\n');
  const start = lines.indexOf(heading);
  if (start < 0) return [];
  const end = lines.findIndex((l, i) => i > start && /^##? /.test(l));
  return lines.slice(start + 1, end < 0 ? undefined : end);
}

const qa = (faq: { q: string; a: string }[]) => faq.flatMap(({ q, a }) => [`Q: ${q}`, `A: ${a}`]);

describe('llms.txt common questions', () => {
  it('are the homepage FAQ, every entry, with the placeholders filled', () => {
    const faq = homeFaq('en');
    assert.equal(faq.length, Object.keys(en.marketing.faq.items).length);
    for (const { a } of faq) assert.doesNotMatch(a, /\{\w+\}/);
    const block = sectionOf(buildLlmsTxt(), '## Common questions').filter(Boolean);
    assert.deepEqual(block, qa(faq));
  });

  it('match the English homepage block of llms-full.txt, which carries them only once', () => {
    const full = buildLlmsFullTxt();
    assert.equal(full.includes('## Common questions'), false);
    const english = sectionOf(full, '## FAQ in English');
    const home = english.slice(english.findIndex((l) => /^### https?:\/\/[^/]+\/en$/.test(l)) + 1);
    const homeBlock = home.slice(0, home.findIndex((l) => l.startsWith('### '))).filter(Boolean);
    assert.deepEqual(homeBlock, sectionOf(buildLlmsTxt(), '## Common questions').filter(Boolean));
  });
});
