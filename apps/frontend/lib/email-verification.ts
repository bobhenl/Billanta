/**
 * Proof that a user reads the inbox they signed up with (`users.email_verified`).
 *
 * Password signups get a 24-hour link (`app/api/auth/register`, and again
 * from the dashboard banner); it uses the same one-time token storage as
 * the change of sign-in e-mail (`lib/user-tokens.ts`). Google sign-ins are
 * marked verified on the spot when Google says it checked the address.
 * Nothing is blocked while an address is unverified: the flag only gates
 * staff tools (`PlatformAdminGuard`) and drives the dashboard banner.
 */
import { and, eq, isNull, sql } from 'drizzle-orm';
import { LOCALES, type AppLocale } from '../i18n/locales';
import { users } from './auth-schema';
import { db } from './db';
import { sendEmailVerificationEmail } from './email';
import { AUTH_LIMITS, allow } from './rate-limit';
import { SITE_URL } from './site';
import { EMAIL_VERIFY_PREFIX, issueUserToken, redeemUserToken, revokeUserTokens } from './user-tokens';

export const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60 * 1000;

/** The UI language the e-mail is written in and the link opens; Czech for anything not routed. */
export function verifyLinkLocale(value: string | null | undefined): AppLocale {
  const code = (value ?? '').trim().toLowerCase();
  return (LOCALES as readonly string[]).includes(code) ? (code as AppLocale) : 'cs';
}

/** Issues a fresh link (any older one stops working) and queues the e-mail. Throws if either step fails. */
export async function sendEmailVerification(userId: string, email: string, locale: string): Promise<void> {
  const lang = verifyLinkLocale(locale);
  const raw = await issueUserToken(EMAIL_VERIFY_PREFIX, userId, email, EMAIL_VERIFY_TTL_MS);
  const confirmUrl = `${SITE_URL}/api/auth/verify-email?token=${raw}&locale=${lang}`;
  try {
    await sendEmailVerificationEmail({ to: email, confirmUrl, userId, validMinutes: EMAIL_VERIFY_TTL_MS / 60_000, locale: lang });
  } catch (error) {
    await revokeUserTokens(EMAIL_VERIFY_PREFIX, userId);
    throw error;
  }
  if (process.env.NODE_ENV !== 'production') {
    // Local dev usually has no Resend key, so print the link to keep the flow testable.
    console.info(`[dev] email verification link for ${email}: ${confirmUrl}`);
  }
}

/**
 * Redeems a link from the e-mail. Only counts while the account still has
 * the address the link was sent to: after a change of sign-in e-mail, an
 * old link proves nothing about the new one.
 */
export async function confirmEmailVerification(raw: string): Promise<'verified' | 'invalid'> {
  const pending = await redeemUserToken(EMAIL_VERIFY_PREFIX, raw);
  if (!pending) return 'invalid';
  const updated = await db
    .update(users)
    .set({ emailVerified: sql`coalesce(${users.emailVerified}, now())`, updatedAt: new Date() })
    .where(and(eq(users.id, pending.userId), eq(users.email, pending.email)))
    .returning({ id: users.id });
  return updated.length ? 'verified' : 'invalid';
}

export type ResendResult = 'sent' | 'already_verified' | 'rate_limited' | 'failed';

/** The dashboard banner's "send again". Limited per user, like the other auth mails. */
export async function resendEmailVerification(userId: string, locale: string): Promise<ResendResult> {
  if (!allow(`verify-email:user:${userId}`, AUTH_LIMITS.verifyEmailPerUser)) return 'rate_limited';
  const [user] = await db
    .select({ email: users.email, emailVerified: users.emailVerified, isDemo: users.isDemo })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user || user.isDemo) return 'failed';
  if (user.emailVerified) return 'already_verified';
  try {
    await sendEmailVerification(userId, user.email, locale);
    return 'sent';
  } catch (error) {
    console.error('Failed to queue email verification', error);
    return 'failed';
  }
}

/**
 * Whether the OAuth provider itself vouches for the address. Only Google for
 * now: its ID token carries `email_verified`, and Google accounts on
 * non-Gmail addresses can be unverified, so the flag is read, not assumed.
 */
export function providerVerifiedEmail(provider: string | undefined, profile: unknown): boolean {
  if (provider !== 'google') return false;
  return (profile as { email_verified?: unknown } | null | undefined)?.email_verified === true;
}

/**
 * After a Google sign-in: marks the address verified if it was not yet and
 * it is still the address Google confirmed. Never overwrites an earlier
 * verification time.
 */
export async function markProviderVerified(
  user: { id?: string | null },
  provider: string | undefined,
  profile: unknown
): Promise<boolean> {
  const email = (profile as { email?: unknown } | null | undefined)?.email;
  if (!user.id || typeof email !== 'string' || !providerVerifiedEmail(provider, profile)) return false;
  const updated = await db
    .update(users)
    .set({ emailVerified: new Date(), updatedAt: new Date() })
    .where(and(eq(users.id, user.id), sql`lower(${users.email}) = ${email.trim().toLowerCase()}`, isNull(users.emailVerified)))
    .returning({ id: users.id });
  return updated.length > 0;
}
