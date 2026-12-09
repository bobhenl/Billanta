import { NextResponse, type NextRequest } from 'next/server';
import { SITE_URL } from '@/lib/site';
import { ApiError, apiRedirectLocation, NotSignedInError } from '@/lib/api-client';

/**
 * Starts the Dropbox or OneDrive consent flow, the same way the Google Drive
 * route does: the backend (as the signed-in owner) answers with the
 * provider's authorize URL, the provider redirects back to the backend
 * callback, which lands on `/settings/backup?connected=<provider>`.
 */
export async function startCloudAuthorize(request: NextRequest, provider: 'dropbox' | 'onedrive') {
  // Allow-listed: `/${locale}` with locale=/evil.example would be a protocol-relative open redirect.
  const requested = request.nextUrl.searchParams.get('locale') ?? 'cs';
  const locale = ['cs', 'sk', 'en'].includes(requested) ? requested : 'cs';
  const back = new URL(`/${locale}/settings/backup`, SITE_URL);
  try {
    return NextResponse.redirect(await apiRedirectLocation(`/api/v1/backup-destinations/${provider}/authorize`));
  } catch (error) {
    if (error instanceof NotSignedInError) return NextResponse.redirect(new URL(`/${locale}/login`, SITE_URL));
    // 403 is TwoFactorGuard; 400 means the provider's client id/secret are not set on this deployment.
    const needsTwoFactor = error instanceof ApiError && error.status === 403 && error.body.includes('two_factor_required');
    back.searchParams.set('error', needsTwoFactor ? 'two_factor_required' : `${provider}_unavailable`);
    return NextResponse.redirect(back);
  }
}
