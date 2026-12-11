/*
 * Server-side check of a Cloudflare Turnstile token. Shared because the
 * public forms post to two servers: sign-up, sign-in and the password reset
 * request live in Next.js route handlers, the newsletter and the profile
 * order/message forms in the NestJS API. Both must answer the same way.
 *
 * The contract: with no secret configured the check is off and every request
 * passes (dev, and production until the owner creates the keys). With a
 * secret, anything short of Cloudflare saying `success: true` for the
 * expected action is a failure, including our own network error or timeout.
 */

export const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
/** Header the frontend's server code uses to pass the token on to the backend. */
export const TURNSTILE_TOKEN_HEADER = 'x-turnstile-token';

/**
 * Why a check failed, so a form can say something useful:
 * - `missing`: no token reached us, i.e. the widget never ran (content
 *   blocker, a network that cannot reach challenges.cloudflare.com).
 * - `expired`: the token was older than 300 s, already used or not valid. Submitting
 *   again with a fresh token works.
 * - `failed`: anything else, our own failure to ask Cloudflare included.
 */
export type TurnstileFailure = 'missing' | 'expired' | 'failed';
export type TurnstileResult = { ok: true; skipped: boolean } | { ok: false; reason: TurnstileFailure };

export interface TurnstileCheck {
  /** TURNSTILE_SECRET_KEY. Empty or missing turns the check off. */
  secret: string | null | undefined;
  token: unknown;
  /** The visitor's address, passed on as `remoteip`. Optional for Cloudflare. */
  ip?: string | null;
  /** The `action` the widget was rendered with. A token minted for another form is refused. */
  action?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/** Real tokens are around 1-2 kB; Cloudflare documents 2048 characters as the maximum. */
const MAX_TOKEN_LENGTH = 2048;

export async function verifyTurnstileToken(check: TurnstileCheck): Promise<TurnstileResult> {
  const secret = check.secret?.trim();
  if (!secret) return { ok: true, skipped: true };
  const token = check.token;
  if (typeof token !== 'string' || !token || token.length > MAX_TOKEN_LENGTH) return { ok: false, reason: 'missing' };

  // One idempotency key for both tries below: Cloudflare redeems a token once,
  // so a plain resend after a timeout would come back as timeout-or-duplicate
  // whenever the first request did arrive. With the key it repeats its verdict.
  const body = new URLSearchParams({ secret, response: token, idempotency_key: globalThis.crypto.randomUUID() });
  if (check.ip) body.set('remoteip', check.ip);
  // Our own network error or timeout is tried once more. It is ours to finish,
  // not the visitor's: on 11 Dec 2026 an overloaded frontend turned real
  // sign-ups away with 'failed' because the 5 s timer ran out in our queue.
  let res: Response | undefined;
  for (let attempt = 1; !res; attempt++) {
    try {
      res = await (check.fetchImpl ?? fetch)(TURNSTILE_VERIFY_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body,
        signal: AbortSignal.timeout(check.timeoutMs ?? 8000)
      });
    } catch (error) {
      console.warn(`[turnstile] siteverify unreachable (try ${attempt}/2): ${(error as Error)?.name ?? error}`);
      if (attempt >= 2) return { ok: false, reason: 'failed' };
    }
  }
  try {
    if (!res.ok) {
      console.warn(`[turnstile] siteverify HTTP ${res.status}`);
      return { ok: false, reason: 'failed' };
    }
    const data = (await res.json()) as { success?: unknown; action?: unknown; 'error-codes'?: unknown };
    if (data?.success !== true) {
      const codes = Array.isArray(data?.['error-codes']) ? (data['error-codes'] as unknown[]) : [];
      // The codes only, never the token.
      console.warn(`[turnstile] rejected: ${JSON.stringify(codes)} action=${check.action ?? '-'}`);
      // Cloudflare reports "older than 300 s" and "already redeemed" under the first
      // code, and documents the second as "invalid or has expired". A fresh token
      // fixes either, so both ask the form to try again.
      if (codes.includes('timeout-or-duplicate') || codes.includes('invalid-input-response')) return { ok: false, reason: 'expired' };
      return { ok: false, reason: 'failed' };
    }
    if (check.action && data.action !== check.action) {
      console.warn(`[turnstile] rejected: action ${String(data.action)} != ${check.action}`);
      return { ok: false, reason: 'failed' };
    }
    return { ok: true, skipped: false };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}
