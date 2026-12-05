import { getLocale } from 'next-intl/server';
import { redirect } from '@/i18n/navigation';
import { apiFetch, NotSignedInError } from '@/lib/api-client';
import { backendMessage } from '@/lib/action-error';

/**
 * Allegro sends the seller back here with `code` and `state`. The code is
 * valid for seconds only, so it is exchanged right away (server-side, with
 * the user's session) and the page redirects to the settings with the result.
 */
export default async function AllegroCallbackPage({ searchParams }: { searchParams: Promise<{ code?: string; state?: string; error?: string }> }) {
  const locale = await getLocale();
  const { code, state, error } = await searchParams;
  let result = 'connected=allegro';
  if (error || !code || !state) {
    result = `error=${error === 'access_denied' ? 'marketplace_access_denied' : 'marketplace_state_invalid'}`;
  } else {
    try {
      await apiFetch('/api/v1/marketplaces/allegro/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, state })
      });
    } catch (e) {
      if (e instanceof NotSignedInError) redirect({ href: '/login', locale });
      const message = backendMessage(e);
      result = `error=${/^[a-z_]+$/.test(message) ? message : 'marketplace_auth_failed'}`;
    }
  }
  redirect({ href: `/settings/marketplaces?${result}`, locale });
}
