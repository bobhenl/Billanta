import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { redirect } from '@/i18n/navigation';
import { Banner } from '@/components/banner';
import { SettingsHeader } from '@/components/settings-header';
import { NotSignedInError, fetchMyCompanies, type CurrentTenant } from '@/lib/api-client';
import { isLegacyCountry } from '@faktur/cz-compliance';
import { fetchTaxCountry } from '@/lib/tenant';
import { selectableCountries } from '@/lib/open-countries';
import { CompaniesManager } from './companies-manager';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('settings.companies');
  return { title: t('title') };
}

/** Settings → Firmy: every company of the account, switch between them, add another one. */
export default async function CompaniesPage() {
  const locale = await getLocale();
  const t = await getTranslations('settings.companies');

  let data: { tenants: CurrentTenant[]; active: CurrentTenant };
  try {
    data = await fetchMyCompanies();
  } catch (error) {
    if (error instanceof NotSignedInError) redirect({ href: '/login', locale });
    return <Banner tone="err" title={t('loadError')} className="mt-6" />;
  }

  // A new company starts in the active one's country; "živnosti" is a Czech / Slovak word.
  const country = await fetchTaxCountry();
  const countries = selectableCountries();
  return (
    <div className="mx-auto max-w-3xl">
      <SettingsHeader title={t(isLegacyCountry(country) ? 'title' : 'titleGeneric')} />
      <CompaniesManager
        companies={data.tenants}
        activeId={data.active.id}
        country={countries.includes(country) ? country : 'CZ'}
        countries={countries}
      />
    </div>
  );
}
