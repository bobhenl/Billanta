import { getLocale } from 'next-intl/server';
import { redirect } from '@/i18n/navigation';

/** Platform payouts moved under Bank; old bookmarks and links keep working. */
export default async function PayoutImportsMovedPage() {
  redirect({ href: '/bank/payouts', locale: await getLocale() });
}
