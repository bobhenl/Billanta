// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { before, describe, it } from 'node:test';

let m: typeof import('./client-messages');
const root = fileURLToPath(new URL('..', import.meta.url));
const msgs: Record<string, any> = {};
before(async () => {
  m = await import('./client-messages');
  for (const l of ['en', 'cs', 'sk']) msgs[l] = JSON.parse(readFileSync(join(root, 'messages', `${l}.json`), 'utf8'));
});

function* sources(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* sources(path);
    else if (/\.tsx?$/.test(entry.name) && !entry.name.endsWith('.test.ts')) yield path;
  }
}

function has(tree: unknown, path: string): boolean {
  let node = tree;
  for (const part of path.split('.')) {
    if (!node || typeof node !== 'object' || !(part in node)) return false;
    node = (node as Record<string, unknown>)[part];
  }
  return true;
}

/**
 * Every literal key a client component reads through `useTranslations` from
 * a server-only namespace: `const t = useTranslations('ns')` followed by
 * `t('key')`, `t.rich('key')` and the like.
 */
function serverOnlyReads(): { file: string; key: string }[] {
  const out: { file: string; key: string }[] = [];
  for (const dir of ['app', 'components', 'lib']) {
    for (const file of sources(join(root, dir))) {
      const src = readFileSync(file, 'utf8');
      if (!/^\s*['"]use client['"]/.test(src)) continue;
      // A file declares `t` once per component, so a read belongs to the
      // declaration before it.
      const decls = [...src.matchAll(/const (\w+) = useTranslations\(['"]([\w.]+)['"]\)/g)];
      decls.forEach((d, i) => {
        const [, name, ns] = d as unknown as [string, string, string];
        // `embeds` gets its own provider (components/embed-section.tsx).
        if (!m.SERVER_ONLY.includes(ns.replace(/\..*/, '')) || ns.startsWith('embeds')) return;
        const scope = src.slice(d.index, decls[i + 1]?.index);
        for (const [, key] of scope.matchAll(new RegExp(`\\b${name}(?:\\.(?:rich|markup|raw|has))?\\(['"]([\\w.]+)['"]`, 'g'))) {
          out.push({ file: relative(root, file), key: `${ns}.${key}` });
        }
      });
    }
  }
  return out;
}

describe('publicClientMessages', () => {
  it('finds the client reads of server-only namespaces', () => {
    const keys = serverOnlyReads().map((r) => r.key);
    assert.ok(keys.includes('schoolLessons.abroadNote.body'));
    assert.ok(keys.includes('schools.abroad.title'));
  });

  it('keeps every key a public client component reads from a server-only namespace', () => {
    for (const locale of ['en', 'cs', 'sk']) {
      const sent = m.publicClientMessages(msgs[locale]);
      for (const { file, key } of serverOnlyReads()) {
        if (!has(msgs[locale], key)) continue;
        assert.ok(has(sent, key), `${file} reads ${key}, which the public provider strips (${locale}); add it to CLIENT_PICKS`);
      }
    }
  });

  it('still leaves the long server-only copy out', () => {
    const sent = m.publicClientMessages(msgs.en);
    assert.deepEqual(Object.keys(sent.schoolLessons as object), ['abroadNote']);
    assert.equal(has(sent, 'schools.faq'), false);
    assert.equal(sent.legal, undefined);
  });
});
