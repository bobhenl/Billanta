// node --test deploy/check-keys.test.mjs < /dev/null
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectJunk, safeCode, classifyHttp, classifyTurnstile, runChecks, formatRows } from './check-keys.mjs';

test('detectJunk passes clean keys', () => {
  for (const v of ['0x4AAAAAAAbcdefghijk', 'sk_live_abc123', 're_AbC.123-xyz', 'a"b', '']) {
    assert.deepEqual(detectJunk(v), [], v);
  }
});

test('detectJunk flags the bracketed paste seen on prod', () => {
  const got = detectJunk('\x1b[200~0x4AAAAAAAbcdefghijk\x1b[201~');
  assert.ok(got.includes('bracketed paste'));
  assert.ok(got.includes('escape char'));
  // Markers without the ESC byte (some terminals drop it) still count.
  assert.deepEqual(detectJunk('[200~abc[201~'), ['bracketed paste']);
  assert.deepEqual(detectJunk('abc\x1b'), ['escape char']);
});

test('detectJunk flags whitespace, quotes and invisible characters', () => {
  assert.deepEqual(detectJunk(' abc'), ['whitespace']);
  assert.deepEqual(detectJunk('abc\r'), ['whitespace']);
  assert.deepEqual(detectJunk('abc\n'), ['whitespace']);
  assert.deepEqual(detectJunk('"abc"'), ['quotes']);
  assert.deepEqual(detectJunk("'abc'"), ['quotes']);
  assert.deepEqual(detectJunk('ab​c'), ['invisible char']);
  assert.deepEqual(detectJunk('ab\x07c'), ['control char']);
});

test('safeCode drops anything that is not a short token or overlaps a secret', () => {
  const key = 'sk-proj-SUPERSECRETKEY123456';
  assert.equal(safeCode('invalid_api_key', [key]), 'invalid_api_key');
  assert.equal(safeCode('Incorrect API key provided: sk-proj-SU***56', [key]), '');
  assert.equal(safeCode('SUPERSECRET', [key]), '');
  assert.equal(safeCode(key, [key]), '');
  assert.equal(safeCode(190, [key]), '190');
  assert.equal(safeCode(undefined), '');
});

test('classifyHttp', () => {
  assert.deepEqual(classifyHttp({ status: 200, json: {} }), { state: 'OK', reason: '' });
  assert.deepEqual(classifyHttp({ status: 401, json: { error: { code: 'invalid_api_key' } } }), { state: 'FAIL', reason: '401 invalid_api_key' });
  assert.deepEqual(classifyHttp({ status: 400, json: { name: 'validation_error' } }), { state: 'FAIL', reason: '400 validation_error' });
  assert.deepEqual(classifyHttp({ status: 400, json: { error: { code: 190, type: 'OAuthException' } } }), { state: 'FAIL', reason: '400 190' });
  assert.equal(classifyHttp({ status: 401, json: { name: 'restricted_api_key' } }).state, 'OK');
  assert.equal(classifyHttp({ status: 403, json: { error: { type: 'permission_error' } } }).state, 'OK');
  assert.deepEqual(classifyHttp({ status: 403, json: { error: { code: 'forbidden' } } }), { state: 'FAIL', reason: '403 forbidden' });
  assert.deepEqual(classifyHttp({ status: 0, json: null, error: 'TimeoutError' }), { state: 'FAIL', reason: 'network TimeoutError' });
  assert.deepEqual(classifyHttp({ status: 502, json: null }), { state: 'FAIL', reason: '502' });
});

test('classifyTurnstile', () => {
  const r = (codes, success = false) => classifyTurnstile({ status: 200, json: { success, 'error-codes': codes } });
  assert.equal(r(['invalid-input-response']).state, 'OK');
  assert.deepEqual(r(['invalid-input-secret']), { state: 'FAIL', reason: 'invalid-input-secret' });
  assert.equal(r(['invalid-input-secret', 'invalid-input-response']).state, 'FAIL');
  assert.equal(r(['missing-input-secret']).state, 'FAIL');
  assert.equal(r(['internal-error']).state, 'FAIL');
  assert.equal(r([], true).state, 'OK');
  assert.equal(classifyTurnstile({ status: 500, json: null }).state, 'FAIL');
});

test('runChecks never prints a key, even when the provider echoes it', async () => {
  const env = {
    TURNSTILE_SECRET_KEY: '\x1b[200~0x4AAAAAAATurnstileSecret\x1b[201~',
    RESEND_API_KEY: 're_ResendSecretValue123',
    OPENAI_API_KEY: 'sk-OpenAiSecretValue456',
    TELEGRAM_BOT_TOKEN: '123456:TelegramSecretValue',
    GOOGLE_CLIENT_ID: 'google-id-value.apps.googleusercontent.com',
    GOOGLE_CLIENT_SECRET: 'GOCSPX-GoogleSecretValue',
    GITHUB_CLIENT_ID: 'gh-id-value',
    JWT_SECRET: ' jwt-secret-value-with-space',
    NEXTAUTH_SECRET: 'nextauth-secret-value',
    STRIPE_WEBHOOK_SECRET: '',
    PATH: '/usr/bin',
  };
  const seen = [];
  const fakeFetch = async (url, init) => {
    seen.push(url);
    if (url.includes('api.telegram.org')) {
      // Errors may carry the URL, and with it the token.
      throw Object.assign(new Error(`request to ${url} failed`), { cause: { code: 'ECONNRESET' } });
    }
    const auth = init.headers?.authorization ?? '';
    const echoed = auth.replace('Bearer ', '');
    if (url.includes('openai')) {
      return new Response(JSON.stringify({ error: { message: `Incorrect API key provided: ${echoed}`, code: echoed } }), { status: 401 });
    }
    return new Response(JSON.stringify({ data: [], echo: echoed }), { status: 200 });
  };
  const rows = await runChecks(env, fakeFetch);
  const out = formatRows(rows);
  for (const [name, value] of Object.entries(env)) {
    if (name === 'PATH' || !value) continue;
    const core = value.replace(/\x1b\[20[01]~/g, '').trim();
    assert.ok(!out.includes(core.slice(0, 8)), `${name} leaked`);
    assert.ok(!out.includes(core.slice(-8)), `${name} leaked`);
  }

  const by = Object.fromEntries(rows.map((r) => [r.name, r]));
  assert.match(by.TURNSTILE_SECRET_KEY.reason, /paste junk/);
  assert.ok(!seen.some((u) => u.includes('turnstile')), 'junk keys are not sent anywhere');
  assert.equal(by.RESEND_API_KEY.state, 'OK');
  assert.deepEqual(by.OPENAI_API_KEY, { name: 'OPENAI_API_KEY', state: 'FAIL', reason: '401' });
  assert.deepEqual(by.TELEGRAM_BOT_TOKEN, { name: 'TELEGRAM_BOT_TOKEN', state: 'FAIL', reason: 'network ECONNRESET' });
  assert.equal(by.STRIPE_SECRET_KEY.state, 'off');
  assert.equal(by['GOOGLE_CLIENT_ID/SECRET'].reason, 'format ok (not live-tested)');
  assert.deepEqual(by['GITHUB_CLIENT_ID/SECRET'], { name: 'GITHUB_CLIENT_ID/SECRET', state: 'FAIL', reason: 'half set: GITHUB_CLIENT_SECRET empty' });
  assert.match(by.JWT_SECRET.reason, /paste junk: whitespace/);
  assert.equal(by.NEXTAUTH_SECRET.state, 'OK');
  assert.equal(by.STRIPE_WEBHOOK_SECRET.state, 'off');
  assert.equal(by.PATH, undefined);
});

test('Paddle uses the sandbox base only when PADDLE_ENV says so', async () => {
  const urls = [];
  const fakeFetch = async (url) => (urls.push(url), new Response('{}', { status: 200 }));
  await runChecks({ PADDLE_API_KEY: 'pdl_x', PADDLE_ENV: 'Sandbox ' }, fakeFetch);
  await runChecks({ PADDLE_API_KEY: 'pdl_x' }, fakeFetch);
  assert.deepEqual(urls, ['https://sandbox-api.paddle.com/event-types', 'https://api.paddle.com/event-types']);
});
