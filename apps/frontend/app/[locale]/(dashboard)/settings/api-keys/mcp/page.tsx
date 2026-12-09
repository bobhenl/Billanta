import { getLocale } from 'next-intl/server';
import { redirect } from '@/i18n/navigation';

/** The AI assistant guide moved into Integrace a API; old links and bookmarks land on its tab. */
export default async function MovedPage() {
  redirect({ href: '/settings/integrations/assistant', locale: await getLocale() });
}
