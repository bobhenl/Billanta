/**
 * `GET /api/auth/confirm-email?token=…&locale=…` — second half of the
 * "change sign-in email" flow (`requestEmailChange` in
 * `app/[locale]/(dashboard)/settings/profile/actions.ts`). Looks the token up
 * by its SHA-256 hash among pending `email-change:<userId>:<newEmail>` rows,
 * re-checks that the new address is still free, swaps it in and marks it
 * verified (the user just proved they read that inbox). Single-use.
 */
import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { SITE_URL } from '@/lib/site';
import { users } from '@/lib/auth-schema';
import { EMAIL_CHANGE_PREFIX, redeemUserToken } from '@/lib/user-tokens';

export async function GET(request: Request): Promise<NextResponse> {
  const url = new URL(request.url);
  const raw = url.searchParams.get('token') ?? '';
  const localeParam = url.searchParams.get('locale') ?? 'cs';
  const locale = ['cs', 'sk', 'en'].includes(localeParam) ? localeParam : 'cs';
  const done = (result: string) => NextResponse.redirect(new URL(`/${locale}/settings/profile?toast=${result}`, SITE_URL));

  const pending = await redeemUserToken(EMAIL_CHANGE_PREFIX, raw);
  if (!pending) return done('emailChangeInvalid');
  const { userId, email: newEmail } = pending;

  const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.email, newEmail)).limit(1);
  if (taken) return done('emailChangeTaken');
  const updated = await db
    .update(users)
    .set({ email: newEmail, emailVerified: new Date(), updatedAt: new Date() })
    .where(eq(users.id, userId))
    .returning({ id: users.id });
  return done(updated.length ? 'emailChanged' : 'emailChangeInvalid');
}
