import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { redirect } from '@/i18n/navigation';
import { Banner } from '@/components/banner';
import { SettingsHeader } from '@/components/settings-header';
import { NotSignedInError } from '@/lib/api-client';
import { importSourcesFor } from '@/lib/country-ui';
import { importApp } from '@/lib/import-apps';
import { countryPrefsOf } from '@faktur/cz-compliance';
import { canManage, fetchHomeCurrency, fetchMyRole, fetchTaxCountry, fetchTenant } from '@/lib/tenant';
import { isSource, SOURCES } from './import-sources';
import { MigrationWizard } from './migration-wizard';
import { settingsGate } from '@/components/settings-gate';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('settings.import');
  return { title: t('title') };
}

/**
 * Settings → Přechod z jiného systému: contacts + invoice history from a CSV
 * or .xlsx export. `?source=<app>` (from /switch and the welcome screen)
 * opens that app's export steps; a key of lib/import-apps opens its neutral ones.
 */
export default async function ImportSettingsPage({ searchParams }: { searchParams: Promise<{ source?: string | string[] }> }) {
  const { source } = await searchParams;
  const gate = await settingsGate('import');
  if (gate) return gate;
  const locale = await getLocale();
  const t = await getTranslations('settings.import');
  let role: string | null;
  try {
    role = await fetchMyRole();
  } catch (error) {
    if (error instanceof NotSignedInError) redirect({ href: '/login', locale });
    role = null;
  }
  // The Czech and Slovak apps are no source for a company elsewhere.
  const [country, currency, tenant] = await Promise.all([fetchTaxCountry(), fetchHomeCurrency(), fetchTenant().catch(() => null)]);

  return (
    <div className="mx-auto max-w-3xl">
      <SettingsHeader title={t('title')} description={t('description')} />
      {!canManage(role) && (
        <Banner tone="info" className="mt-4">
          {t('readOnly')}
        </Banner>
      )}
      <MigrationWizard
        readOnly={!canManage(role)}
        country={country}
        currency={currency}
        initialSource={isSource(source) && importSourcesFor(SOURCES, country, countryPrefsOf(tenant?.countryPrefs)).includes(source) ? source : undefined}
        initialApp={typeof source === 'string' ? importApp(source)?.key : undefined}
      />
    </div>
  );
}
