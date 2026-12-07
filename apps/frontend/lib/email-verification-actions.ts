'use server';

import { auth } from '@/auth';
import { resendEmailVerification, type ResendResult } from '@/lib/email-verification';

/** "Send again" in the dashboard's unverified-email banner. */
export async function resendVerificationEmail(locale: string): Promise<ResendResult | 'not_signed_in'> {
  const session = await auth();
  if (!session?.user?.id || session.twoFactor === 'pending') return 'not_signed_in';
  return resendEmailVerification(session.user.id, locale);
}
