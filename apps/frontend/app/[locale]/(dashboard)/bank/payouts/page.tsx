import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { redirect } from '@/i18n/navigation';
import { Banner } from '@/components/banner';
import { SettingsHeader } from '@/components/settings-header';
import { apiFetch, NotSignedInError } from '@/lib/api-client';
import { canDo, fetchMyAccess, fetchTaxCountry } from '@/lib/tenant';
import { PayoutImporter, type PendingSelfBilled } from './payout-importer';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('settings.payoutImports');
  return { title: t('title') };
}

/**
 * Bank → Výplaty z platforem (formerly /settings/payout-imports): a Tebex, BuiltByBit, voxel.shop, Herohero,
 * Forendors, Paddle or Gumroad export becomes invoice and expense drafts per month
 * (backend `src/payout-imports/`, docs/payout-imports.md).
 */
export default async function PayoutImportsPage() {
  const locale = await getLocale();
  const t = await getTranslations('settings.payoutImports');
  const tBank = await getTranslations('bank');
  let access: Awaited<ReturnType<typeof fetchMyAccess>> | null = null;
  try {
    access = await fetchMyAccess();
  } catch (error) {
    if (error instanceof NotSignedInError) redirect({ href: '/login', locale });
  }
  const canImport = canDo(access, 'invoices.create') && canDo(access, 'expenses.create');
  const canRecord = canDo(access, 'invoices.issue');
  const [pending, country] = await Promise.all([apiFetch<PendingSelfBilled[]>('/api/v1/payout-imports/pending').catch(() => []), fetchTaxCountry()]);

  return (
    <div className="mx-auto max-w-4xl">
      <SettingsHeader title={t('title')} description={t('description')} back={{ href: '/bank', label: tBank('detail.backToList') }} />
      {!canImport && (
        <Banner tone="info" className="mt-4">
          {t('readOnly')}
        </Banner>
      )}
      <PayoutImporter canImport={canImport} canRecord={canRecord} pending={pending} country={country} />
    </div>
  );
}
