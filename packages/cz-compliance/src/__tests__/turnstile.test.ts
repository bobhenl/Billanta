import { describe, expect, it, vi } from 'vitest';
import { TURNSTILE_VERIFY_URL, verifyTurnstileToken } from '../turnstile.js';

function answer(body: unknown, status = 200) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
}

describe('verifyTurnstileToken', () => {
  it('passes everything without asking Cloudflare when no secret is set', async () => {
    const fetchImpl = answer({ success: false });
    expect(await verifyTurnstileToken({ secret: '', token: undefined, fetchImpl })).toEqual({ ok: true, skipped: true });
    expect(await verifyTurnstileToken({ secret: '  ', token: 'x', fetchImpl })).toEqual({ ok: true, skipped: true });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('rejects a missing, empty or oversized token without a request', async () => {
    const fetchImpl = answer({ success: true });
    for (const token of [undefined, null, '', 42, 'x'.repeat(2049)]) {
      expect(await verifyTurnstileToken({ secret: 's', token, fetchImpl })).toEqual({ ok: false, reason: 'missing' });
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('sends secret, token and IP to siteverify and accepts success for the right action', async () => {
    const fetchImpl = answer({ success: true, action: 'signup' });
    expect(await verifyTurnstileToken({ secret: 's', token: 'tok', ip: '1.2.3.4', action: 'signup', fetchImpl })).toEqual({ ok: true, skipped: false });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(TURNSTILE_VERIFY_URL);
    const sent = new URLSearchParams(String(init.body));
    expect(sent.get('secret')).toBe('s');
    expect(sent.get('response')).toBe('tok');
    expect(sent.get('remoteip')).toBe('1.2.3.4');
  });

  it('refuses a token minted for another form', async () => {
    const fetchImpl = answer({ success: true, action: 'newsletter' });
    expect(await verifyTurnstileToken({ secret: 's', token: 'tok', action: 'signup', fetchImpl })).toEqual({ ok: false, reason: 'failed' });
  });

  it('tells an expired or reused token apart from other failures', async () => {
    expect(await verifyTurnstileToken({ secret: 's', token: 't', fetchImpl: answer({ success: false, 'error-codes': ['timeout-or-duplicate'] }) })).toEqual({
      ok: false,
      reason: 'expired'
    });
    expect(await verifyTurnstileToken({ secret: 's', token: 't', fetchImpl: answer({ success: false, 'error-codes': ['invalid-input-response'] }) })).toEqual({
      ok: false,
      reason: 'failed'
    });
  });

  it('fails closed on an HTTP error, bad JSON or a network error', async () => {
    expect(await verifyTurnstileToken({ secret: 's', token: 't', fetchImpl: answer({ success: true }, 500) })).toEqual({ ok: false, reason: 'failed' });
    const badJson = vi.fn(async () => new Response('<html>', { status: 200 }));
    expect(await verifyTurnstileToken({ secret: 's', token: 't', fetchImpl: badJson })).toEqual({ ok: false, reason: 'failed' });
    const down = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    expect(await verifyTurnstileToken({ secret: 's', token: 't', fetchImpl: down })).toEqual({ ok: false, reason: 'failed' });
  });
});
