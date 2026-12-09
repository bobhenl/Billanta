// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, describe, it } from 'node:test';
import { chatBotsLive, withChatVariants } from './chat-bots';

type Tree = Record<string, unknown>;

const DIR = new URL('../messages/', import.meta.url);
const read = (file: string): Tree => JSON.parse(readFileSync(new URL(file, DIR), 'utf8'));

// The namespaces the public site renders. Legal texts are left out on purpose:
// they describe the bots as a service that may be offered.
const PUBLIC = ['marketing', 'about', 'municipalityPages', 'featurePages', 'guestInvoice', 'comparePage', 'posters', 'vault', 'doc'];
const BOT = /Telegram|WhatsApp/i;

function merge(base: unknown, over: unknown): unknown {
  if (!over || typeof over !== 'object' || Array.isArray(over)) return over;
  if (!base || typeof base !== 'object' || Array.isArray(base)) return over;
  const out: Tree = { ...(base as Tree) };
  for (const [k, v] of Object.entries(over as Tree)) out[k] = merge(out[k], v);
  return out;
}

/** Same as loadMessages: partial locales are merged over en.json. */
const en = read('en.json');
const catalogs = Object.fromEntries(
  readdirSync(DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => [f.replace('.json', ''), merge(en, read(f)) as Tree])
);

function strings(value: unknown, path: string, out: [string, string][] = []): [string, string][] {
  if (typeof value === 'string') out.push([path, value]);
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) strings(v, `${path}.${k}`, out);
  }
  return out;
}

function keys(value: unknown, out: string[] = []): string[] {
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (!Array.isArray(value)) out.push(k);
      keys(v, out);
    }
  }
  return out;
}

describe('chat bot copy', () => {
  it('has every locale', () => {
    assert.ok(Object.keys(catalogs).length >= 20);
    for (const l of ['cs', 'sk', 'en']) assert.ok(catalogs[l], l);
  });

  for (const [locale, messages] of Object.entries(catalogs)) {
    it(`${locale}: no public page mentions Telegram or WhatsApp while the bots are off`, () => {
      const off = withChatVariants(messages, false);
      const hits = PUBLIC.flatMap((ns) => strings(off[ns], ns)).filter(([, s]) => BOT.test(s));
      assert.deepEqual(hits.map(([p]) => p), []);
    });

    it(`${locale}: the chat text is used while the bots are on`, () => {
      const on = withChatVariants(messages, true) as Tree;
      const voice = (on.featurePages as Tree & { items: { voice: { title: string } } }).items.voice;
      assert.match(voice.title, BOT);
      const faq = (on.marketing as { faq: { items: { voice: { a: string } } } }).faq.items.voice;
      assert.match(faq.a, BOT);
      assert.match((on.about as { whatBody: string }).whatBody, BOT);
    });

    it(`${locale}: no Chat variant is left after resolving`, () => {
      for (const live of [false, true]) {
        const left = keys(withChatVariants(messages, live)).filter((k) => k.endsWith('Chat'));
        assert.deepEqual(left, []);
      }
    });
  }

  it('keeps the dictation text as the base value', () => {
    const cs = catalogs.cs as { settings: { channels: { unavailable: string } } };
    assert.ok(cs.settings.channels.unavailable);
    const off = withChatVariants(catalogs.cs, false) as { featurePages: { items: { voice: { title: string } } } };
    assert.match(off.featurePages.items.voice.title, /hlasem v aplikaci/);
  });
});

describe('chatBotsLive', () => {
  const saved = process.env.CHAT_BOTS_LIVE;
  afterEach(() => {
    if (saved === undefined) delete process.env.CHAT_BOTS_LIVE;
    else process.env.CHAT_BOTS_LIVE = saved;
  });

  it('is off unless switched on', () => {
    delete process.env.CHAT_BOTS_LIVE;
    assert.equal(chatBotsLive(), false);
    for (const v of ['', '0', 'false', 'off', 'no']) {
      process.env.CHAT_BOTS_LIVE = v;
      assert.equal(chatBotsLive(), false, v);
    }
    for (const v of ['1', 'true', 'ON', ' yes ']) {
      process.env.CHAT_BOTS_LIVE = v;
      assert.equal(chatBotsLive(), true, v);
    }
  });
});
