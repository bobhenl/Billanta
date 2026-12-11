import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import {
  countryFeatures,
  countryPrefsOf,
  defaultEinvoiceFormat,
  einvoiceFormatsFor,
  hasSwissQrBill,
  isLegacyCountry,
  paymentQrAvailable,
  paymentQrDefault,
  taxStatusNoteOptional
} from '@faktur/cz-compliance';
import { redirect } from '@/i18n/navigation';
import { Banner } from '@/components/banner';
import { SettingsHeader } from '@/components/settings-header';
import { settingsGate } from '@/components/settings-gate';
import { NotSignedInError } from '@/lib/api-client';
import { canManage, fetchMayEditSettings, fetchMyRole, fetchTenant, taxCountryOf, type TenantSettings } from '@/lib/tenant';
import { CountrySettings, type QrKind } from './country-settings';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('settings.country');
  return { title: t('title') };
}

/**
 * Settings → Country and documents: the features the company's country
 * switches on by default (payment QR, the VAT status line, the e-invoice in
 * e-mails, Czech and Slovak apps, the customer register), each with the
 * country's default and the company's own choice. The backend applies them
 * to new documents (see country-prefs.ts in @faktur/cz-compliance).
 */
export default async function CountrySettingsPage() {
  const gate = await settingsGate('country');
  if (gate) return gate;
  const locale = await getLocale();
  const t = await getTranslations('settings.country');

  let tenant: TenantSettings | null;
  let role: string | null;
  try {
    [tenant, role] = await Promise.all([fetchTenant(), fetchMyRole()]);
  } catch (error) {
    if (error instanceof NotSignedInError) redirect({ href: '/login', locale });
    return <Banner tone="err" title={t('loadError')} className="mt-6" />;
  }
  if (!tenant) return <Banner tone="err" title={t('loadError')} className="mt-6" />;

  const country = taxCountryOf(tenant);
  const editable = canManage(role) || (role !== null && (await fetchMayEditSettings('country')));
  // Which payment code this country's invoices carry, for the hint.
  const qrKind: QrKind =
    country === 'SK' ? 'payBySquare' : isLegacyCountry(country) ? 'spayd' : hasSwissQrBill(country) ? 'swiss' : 'epc';

  return (
    <div className="mx-auto max-w-3xl">
      <SettingsHeader title={t('title')} description={t('description')} />
      {!editable && (
        <Banner tone="info" className="mt-4">
          {t('readOnly')}
        </Banner>
      )}
      <CountrySettings
        country={country}
        prefs={countryPrefsOf(tenant.countryPrefs)}
        readOnly={!editable}
        paymentQr={paymentQrAvailable(country) ? { default: paymentQrDefault(country), kind: qrKind } : null}
        taxStatusNote={taxStatusNoteOptional(country)}
        einvoice={{ formats: einvoiceFormatsFor(country), default: defaultEinvoiceFormat(country) }}
        czSkAppsDefault={countryFeatures(country).czSkImportSources}
        finnishReference={country === 'FI'}
      />
    </div>
  );
}
