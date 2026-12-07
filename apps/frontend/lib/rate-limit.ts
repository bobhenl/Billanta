/**
 * In-memory fixed-window limiter for the auth endpoints (sign-in, register,
 * password reset). Per process, which is fine for one frontend instance; with
 * several replicas each one counts on its own, so the limits get looser, not
 * broken. Keys are namespaced by the caller, e.g. `login:ip:1.2.3.4`.
 */
interface Window {
  count: number;
  resetAt: number;
}

const windows = new Map<string, Window>();
const MAX_TRACKED_KEYS = 50_000;

function sweep(now: number) {
  for (const [key, window] of windows) {
    if (window.resetAt <= now) windows.delete(key);
  }
}

/** Counts one attempt for `key`; false once more than `limit` happened within `windowMs`. */
export function takeToken(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  if (windows.size >= MAX_TRACKED_KEYS) sweep(now);
  const current = windows.get(key);
  if (!current || current.resetAt <= now) {
    windows.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  current.count += 1;
  return current.count <= limit;
}

/** Attempts counted for `key` in its current window, without counting one more. */
export function attempts(key: string, now = Date.now()): number {
  const current = windows.get(key);
  return current && current.resetAt > now ? current.count : 0;
}

/** Forgets `key`, e.g. after a successful sign-in. */
export function resetTokens(key: string) {
  windows.delete(key);
}

const MINUTE = 60_000;

/** Limits per action: attempts allowed within the window. */
export const AUTH_LIMITS = {
  loginPerEmail: { limit: 10, windowMs: 15 * MINUTE },
  loginPerIp: { limit: 50, windowMs: 15 * MINUTE },
  registerPerIp: { limit: 5, windowMs: 60 * MINUTE },
  forgotPerIp: { limit: 10, windowMs: 15 * MINUTE },
  forgotPerEmail: { limit: 3, windowMs: 60 * MINUTE },
  resetPerIp: { limit: 20, windowMs: 15 * MINUTE },
  // "Send the confirmation again" from the dashboard banner, same pace as password resets.
  verifyEmailPerUser: { limit: 3, windowMs: 60 * MINUTE },
  // A million six-digit codes: ten tries per quarter hour makes guessing hopeless.
  twoFactorPerUser: { limit: 10, windowMs: 15 * MINUTE }
} as const;

/**
 * Sign-in asks for a Turnstile check once this many attempts were counted in
 * the windows above (a success resets the per-address count, not the IP one).
 * Below that, nobody sees a captcha.
 */
export const LOGIN_CAPTCHA = {
  afterPerEmail: 3,
  afterPerIp: 10
} as const;

/** /api/demo/start; the backend also caps demos per network per day. */
export const DEMO_LIMITS = {
  startPerIp: { limit: 5, windowMs: 10 * MINUTE }
} as const;

/** A whole class joins from one school IP within minutes, so these are roomy. */
export const CLASSROOM_LIMITS = {
  joinPerIp: { limit: 80, windowMs: 10 * MINUTE },
  reenterPerIp: { limit: 60, windowMs: 10 * MINUTE }
} as const;

export function allow(key: string, rule: { limit: number; windowMs: number }): boolean {
  return takeToken(key, rule.limit, rule.windowMs);
}
