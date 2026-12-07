/**
 * `GET /api/auth/verify-email?token=…&locale=…`: the link in the "confirm
 * your email" mail sent after signup (`lib/email-verification.ts`).
 * Single-use. Works signed out too (another browser, the phone's mail app):
 * the toast then shows on the login page instead of the dashboard.
 */
import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { SITE_URL } from '@/lib/site';
import { confirmEmailVerification, verifyLinkLocale } from '@/lib/email-verification';

export async function GET(request: Request): Promise<NextResponse> {
  const url = new URL(request.url);
  const locale = verifyLinkLocale(url.searchParams.get('locale'));
  const result = await confirmEmailVerification(url.searchParams.get('token') ?? '');
  const session = await auth().catch(() => null);
  const page = session?.user ? 'dashboard' : 'login';
  const toast = result === 'verified' ? 'emailVerified' : 'emailVerifyInvalid';
  return NextResponse.redirect(new URL(`/${locale}/${page}?toast=${toast}`, SITE_URL));
}
