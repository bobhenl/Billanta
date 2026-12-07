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
 * - `expired`: the token was older than 300 s or already used. Submitting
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

  const body = new URLSearchParams({ secret, response: token });
  if (check.ip) body.set('remoteip', check.ip);
  try {
    const res = await (check.fetchImpl ?? fetch)(TURNSTILE_VERIFY_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(check.timeoutMs ?? 5000)
    });
    if (!res.ok) return { ok: false, reason: 'failed' };
    const data = (await res.json()) as { success?: unknown; action?: unknown; 'error-codes'?: unknown };
    if (data?.success !== true) {
      const codes = Array.isArray(data?.['error-codes']) ? data['error-codes'] : [];
      // Cloudflare reports "older than 300 s" and "already redeemed" under this one code.
      if (codes.includes('timeout-or-duplicate')) return { ok: false, reason: 'expired' };
      return { ok: false, reason: 'failed' };
    }
    if (check.action && data.action !== check.action) return { ok: false, reason: 'failed' };
    return { ok: true, skipped: false };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}
