import 'server-only';
import { NextResponse } from 'next/server';
import { verifyTurnstileToken, type TurnstileResult } from '@faktur/cz-compliance';

/**
 * Cloudflare Turnstile for the forms whose handler runs in Next.js (sign-up,
 * sign-in after failed attempts, the password reset request). The forms whose
 * handler is the backend pass the token on with `TURNSTILE_TOKEN_HEADER`
 * instead, and the backend checks it (apps/backend/src/common/turnstile.ts).
 *
 * Off while TURNSTILE_SECRET_KEY is empty. Set it only after a build with
 * NEXT_PUBLIC_TURNSTILE_SITE_KEY is live, or every protected form fails.
 */
export function turnstileEnabled(): boolean {
  return Boolean(process.env.TURNSTILE_SECRET_KEY?.trim());
}

export function checkTurnstile(token: unknown, ip: string, action: string): Promise<TurnstileResult> {
  return verifyTurnstileToken({ secret: process.env.TURNSTILE_SECRET_KEY, token, ip, action });
}

/** The answer a route handler gives for a failed check; the form maps `reason` to a message. */
export function captchaFailedResponse(result: Extract<TurnstileResult, { ok: false }>): NextResponse {
  return NextResponse.json({ error: 'captcha_failed', reason: result.reason }, { status: 403 });
}
