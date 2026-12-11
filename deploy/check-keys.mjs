#!/usr/bin/env node
// Read-only health check of the API keys in the server .env. Runs inside the
// backend container, which gets the whole .env through env_file:
//   docker cp deploy/check-keys.mjs billanta-backend-1:/tmp/k.mjs && docker exec billanta-backend-1 node /tmp/k.mjs
//
// Why: in Dec 2026 TURNSTILE_SECRET_KEY carried terminal bracketed-paste
// markers (ESC[200~ ... ESC[201~) and Cloudflare refused it for a week
// without anyone noticing.
//
// Prints one line per key group and never a key, a part of one or a raw
// response body (some providers echo part of the key in their errors). Only
// short error codes are shown, and only when they are not a piece of a key.
// Every live probe is a single read-only request: nothing sends, writes or
// charges. Exit code 1 when a filled key fails.
import { pathToFileURL } from 'node:url';

const TIMEOUT_MS = 10_000;

/** Env names that hold something secret or key-like. */
export const SECRET_NAME = /KEY|TOKEN|SECRET|PASSWORD|CLIENT_ID/;

/**
 * What is wrong with a pasted value, as short labels (empty when it looks clean).
 * Catches bracketed-paste markers, other control characters, invisible
 * Unicode, surrounding whitespace and quotes copied along with the value.
 */
export function detectJunk(value) {
  if (typeof value !== 'string' || value === '') return [];
  const found = [];
  if (value.includes('[200~') || value.includes('[201~')) found.push('bracketed paste');
  if (value.includes('\x1b')) found.push('escape char');
  // eslint-disable-next-line no-control-regex
  else if (/[\x00-\x08\x0e-\x1f\x7f]/.test(value)) found.push('control char');
  if (/[​-‍⁠﻿]/.test(value)) found.push('invisible char');
  if (value !== value.trim() || /^[ ]|[ ]$/.test(value)) found.push('whitespace');
  else if (/[\r\n]/.test(value)) found.push('line break');
  if (value.length >= 2 && /^(["'`]).*\1$/s.test(value)) found.push('quotes');
  return found;
}

/**
 * A short error code from a response, safe to print: a plain token, at most
 * 40 characters, that is not a piece of any secret. Anything else gives ''.
 */
export function safeCode(raw, secrets = []) {
  if (raw === null || raw === undefined) return '';
  const code = String(raw).trim();
  if (!/^[A-Za-z0-9_.-]{1,40}$/.test(code)) return '';
  const lower = code.toLowerCase();
  for (const secret of secrets) {
    if (!secret) continue;
    const s = String(secret).toLowerCase();
    // Short codes like "401" may well occur inside a long key by chance;
    // that leaks nothing. From 6 characters on, refuse any overlap.
    if (code.length >= 6 && s.includes(lower)) return '';
    if (s.length >= 4 && lower.includes(s)) return '';
  }
  return code;
}

/** The error code fields providers put in their JSON errors, first match wins. */
export function errorCode(json, secrets = []) {
  if (!json || typeof json !== 'object') return '';
  const err = json.error;
  const candidates = [
    err && typeof err === 'object' ? err.code : undefined,
    err && typeof err === 'object' ? err.type : undefined,
    typeof err === 'string' ? err : undefined,
    json.name,
    json.code,
    // Telegram: "Unauthorized" says more than its error_code, a copy of the status.
    json.description,
    json.error_code,
    Array.isArray(json.errors) ? json.errors[0]?.error ?? json.errors[0]?.type : undefined,
  ];
  for (const c of candidates) {
    const code = safeCode(c, secrets);
    if (code) return code;
  }
  return '';
}

// Codes that mean "the key is real, it just may not read this endpoint".
const PERMISSION_CODES = new Set(['restricted_api_key', 'permission_error', 'insufficient_permissions']);

/** OK/FAIL for an ordinary authenticated GET. */
export function classifyHttp({ status, json, error }, secrets = []) {
  if (error) return { state: 'FAIL', reason: `network ${safeCode(error, secrets) || 'error'}` };
  const code = errorCode(json, secrets);
  if (status >= 200 && status < 300) return { state: 'OK', reason: '' };
  if (PERMISSION_CODES.has(code)) return { state: 'OK', reason: `key valid, probe not permitted (${code})` };
  return { state: 'FAIL', reason: [String(status), code].filter(Boolean).join(' ') };
}

/** Turnstile siteverify with a dummy token: a refused token proves the secret works. */
export function classifyTurnstile({ status, json, error }, secrets = []) {
  if (error) return { state: 'FAIL', reason: `network ${safeCode(error, secrets) || 'error'}` };
  if (!json || typeof json !== 'object') return { state: 'FAIL', reason: `${status} no json` };
  if (json.success === true) return { state: 'OK', reason: 'accepted a dummy token (test secret?)' };
  const codes = Array.isArray(json['error-codes']) ? json['error-codes'].map((c) => safeCode(c, secrets)).filter(Boolean) : [];
  if (codes.includes('invalid-input-secret') || codes.includes('missing-input-secret')) {
    return { state: 'FAIL', reason: codes.join(',') };
  }
  if (codes.includes('invalid-input-response')) return { state: 'OK', reason: '' };
  return { state: 'FAIL', reason: [String(status), codes.join(',')].filter(Boolean).join(' ') };
}

/**
 * The live probes. Endpoints follow how the apps use each key: Paddle the
 * base from paddleApiBase() in apps/backend/src/billing/paddle.ts, WhatsApp
 * the Graph version pinned in apps/ai-service, Companies House the Basic
 * auth of searchCompaniesHouse() in packages/cz-compliance.
 */
export const LIVE_CHECKS = [
  {
    name: 'TURNSTILE_SECRET_KEY',
    request: (key) => ({
      url: 'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      init: {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ secret: key, response: 'XXXX.DUMMY' }).toString(),
      },
    }),
    classify: classifyTurnstile,
  },
  {
    name: 'RESEND_API_KEY',
    request: (key) => ({ url: 'https://api.resend.com/domains', init: { headers: { authorization: `Bearer ${key}` } } }),
  },
  {
    name: 'PADDLE_API_KEY',
    request: (key, env) => ({
      url: `${env.PADDLE_ENV?.trim().toLowerCase() === 'sandbox' ? 'https://sandbox-api.paddle.com' : 'https://api.paddle.com'}/event-types`,
      init: { headers: { authorization: `Bearer ${key}`, 'Paddle-Version': '1' } },
    }),
  },
  {
    name: 'STRIPE_SECRET_KEY',
    request: (key) => ({ url: 'https://api.stripe.com/v1/balance', init: { headers: { authorization: `Bearer ${key}` } } }),
  },
  {
    name: 'OPENAI_API_KEY',
    request: (key) => ({ url: 'https://api.openai.com/v1/models', init: { headers: { authorization: `Bearer ${key}` } } }),
  },
  {
    name: 'ANTHROPIC_API_KEY',
    request: (key) => ({
      url: 'https://api.anthropic.com/v1/models?limit=1',
      init: { headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' } },
    }),
  },
  {
    name: 'TELEGRAM_BOT_TOKEN',
    // The Bot API only takes the token in the path. It never reaches the output:
    // network errors are reduced to their code below.
    request: (key) => ({ url: `https://api.telegram.org/bot${key}/getMe`, init: {} }),
  },
  {
    name: 'WHATSAPP_ACCESS_TOKEN',
    request: (key) => ({ url: 'https://graph.facebook.com/v21.0/me?fields=id', init: { headers: { authorization: `Bearer ${key}` } } }),
  },
  {
    name: 'COMPANIES_HOUSE_API_KEY',
    request: (key) => ({
      url: 'https://api.company-information.service.gov.uk/search/companies?q=billanta&items_per_page=1',
      init: { headers: { authorization: `Basic ${Buffer.from(`${key}:`).toString('base64')}` } },
    }),
  },
];

async function probe(check, key, env, fetchImpl) {
  const { url, init } = check.request(key, env);
  let status = 0;
  let json = null;
  try {
    const res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    status = res.status;
    const text = await res.text();
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  } catch (e) {
    // Only the error's code or class name, never its message: it can carry the URL.
    return { status, json, error: e?.cause?.code ?? e?.name ?? 'error' };
  }
  return { status, json };
}

/**
 * Checks every key in env and returns the report rows. Pure apart from the
 * fetchImpl it is given, so the test can run it against a fake provider.
 */
export async function runChecks(env, fetchImpl = fetch) {
  const secrets = Object.entries(env)
    .filter(([name, value]) => SECRET_NAME.test(name) && value)
    .map(([, value]) => value);
  const rows = [];
  const done = new Set();
  const junkRow = (label, names) => {
    const bad = names.filter((n) => detectJunk(env[n]).length);
    if (!bad.length) return null;
    const what = [...new Set(bad.flatMap((n) => detectJunk(env[n])))].join(', ');
    return { name: label, state: 'FAIL', reason: `paste junk: ${what}${names.length > 1 ? ` in ${bad.join(', ')}` : ''}` };
  };

  const live = await Promise.all(
    LIVE_CHECKS.map(async (check) => {
      done.add(check.name);
      const key = env[check.name];
      if (!key) return { name: check.name, state: 'off', reason: '(empty)' };
      const junk = junkRow(check.name, [check.name]);
      if (junk) return junk;
      const result = await probe(check, key, env, fetchImpl);
      return { name: check.name, ...(check.classify ?? classifyHttp)(result, secrets) };
    }),
  );
  rows.push(...live);

  // OAuth client pairs (Google, GitHub, Discord, Microsoft, Apple, Seznam,
  // GoPay, Dropbox, ...): no way to test them without a user, so format only.
  const names = Object.keys(env).filter((n) => SECRET_NAME.test(n)).sort();
  for (const idName of names.filter((n) => n.endsWith('_CLIENT_ID'))) {
    const prefix = idName.slice(0, -'_CLIENT_ID'.length);
    const secretName = `${prefix}_CLIENT_SECRET`;
    const pair = [idName, secretName];
    pair.forEach((n) => done.add(n));
    const label = `${prefix}_CLIENT_ID/SECRET`;
    const filled = pair.filter((n) => env[n]);
    if (!filled.length) rows.push({ name: label, state: 'off', reason: '(empty)' });
    else if (filled.length === 1) rows.push({ name: label, state: 'FAIL', reason: `half set: ${pair.find((n) => !env[n])} empty` });
    else rows.push(junkRow(label, pair) ?? { name: label, state: 'OK', reason: 'format ok (not live-tested)' });
  }

  // Everything else (webhook and internal secrets, DB passwords, other keys): format only.
  for (const name of names) {
    if (done.has(name)) continue;
    if (!env[name]) rows.push({ name, state: 'off', reason: '(empty)' });
    else rows.push(junkRow(name, [name]) ?? { name, state: 'OK', reason: 'format ok (not live-tested)' });
  }
  return rows;
}

export function formatRows(rows) {
  const width = Math.max(0, ...rows.map((r) => r.name.length));
  return rows.map((r) => `${r.name.padEnd(width)}  ${r.state}${r.reason ? ` ${r.reason}` : ''}`).join('\n');
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const rows = await runChecks(process.env);
  console.log(formatRows(rows));
  if (rows.some((r) => r.state === 'FAIL')) process.exitCode = 1;
}
