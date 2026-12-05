import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { redirect } from '@/i18n/navigation';
import { Banner } from '@/components/banner';
import { SettingsHeader } from '@/components/settings-header';
import { ApiError, apiFetch, NotSignedInError } from '@/lib/api-client';
import { OAuthClientsAdmin, type AdminOAuthClient } from './oauth-clients-admin';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('adminOAuthClients');
  return { title: t('title'), robots: { index: false, follow: false } };
}

/** Billanta staff only: platforms that may offer "Connect Billanta". Others get a 404, like the other admin pages. */
export default async function AdminOAuthClientsPage() {
  const locale = await getLocale();
  const t = await getTranslations('adminOAuthClients');

  let clients: AdminOAuthClient[];
  try {
    clients = await apiFetch<AdminOAuthClient[]>('/api/v1/admin/oauth-clients');
  } catch (error) {
    if (error instanceof NotSignedInError) redirect({ href: '/login', locale });
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) notFound();
    return <Banner tone="err" title={t('loadError')} className="mt-6" />;
  }

  return (
    <div className="mx-auto max-w-4xl">
      <SettingsHeader title={t('title')} description={t('description')} />
      <OAuthClientsAdmin clients={clients} />
    </div>
  );
}
