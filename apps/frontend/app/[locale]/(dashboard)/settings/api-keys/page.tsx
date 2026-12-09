import { getLocale } from 'next-intl/server';
import { redirect } from '@/i18n/navigation';

/** API klíče moved into Integrace a API; old links and bookmarks land on its tab. */
export default async function MovedPage() {
  redirect({ href: '/settings/integrations/api-keys', locale: await getLocale() });
}
