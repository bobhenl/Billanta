import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { Banner } from '@/components/banner';
import { SettingsHeader } from '@/components/settings-header';
import {
  TAX_DEADLINE_KINDS,
  countryFeatures,
  hasPackTaxCalendar,
  isLegalEntityName,
  isPackLegalEntityName,
  localized,
  packTaxKinds,
  relevantTaxDeadlineKinds,
  withImpliedTaxDeadlineKinds,
  type TaxProfile
} from '@faktur/cz-compliance';
import { fetchNotificationPrefs } from '@/lib/notification-actions';
import { fetchTaxDeadlineMarks } from '@/lib/tax-deadline-actions';
import { fetchMyRole, fetchTenant, taxCountryOf, vatStatusOf } from '@/lib/tenant';
import { NotificationSettings } from './notification-settings';
import { TaxDeadlineMutes } from './tax-deadline-mutes';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('settings.notifications');
  return { title: t('title') };
}

/** Settings → Notifikace: per member, which events reach them and how; per company, which tax deadlines are reminded. */
export default async function NotificationSettingsPage() {
  const t = await getTranslations('settings.notifications');
  const tKinds = await getTranslations('dashboard.taxDeadlines.kinds');
  const locale = await getLocale();
  const [prefs, tenant, marks, role] = await Promise.all([
    fetchNotificationPrefs(),
    fetchTenant().catch(() => null),
    fetchTaxDeadlineMarks(),
    fetchMyRole().catch(() => null)
  ]);
  const country = taxCountryOf(tenant);
  const profile: TaxProfile = {
    country,
    vatStatus: vatStatusOf(tenant),
    legalEntity: isLegalEntityName(tenant?.legalName) || isPackLegalEntityName(tenant?.legalName)
  };
  // Every kind that can apply to the company, plus any muted one that no longer does, so it can still be turned back on.
  const applicable = withImpliedTaxDeadlineKinds(relevantTaxDeadlineKinds(TAX_DEADLINE_KINDS, profile), profile);
  // A pack country (DE, GB…) mutes its own keys in the same table.
  const taxKinds = countryFeatures(country).taxDeadlines
    ? TAX_DEADLINE_KINDS.filter((k) => applicable.includes(k) || marks?.muted.includes(k)).map((k) => ({ key: k, label: tKinds(k) }))
    : hasPackTaxCalendar(country)
      ? packTaxKinds(profile).map((k) => ({ key: k.key, label: localized(k.title, locale) }))
      : [];
  return (
    <div className="mx-auto max-w-3xl">
      <SettingsHeader title={t('title')} description={t('description')} />
      {prefs ? <NotificationSettings prefs={prefs} vatFilings={countryFeatures(country).vatFilings} /> : <Banner tone="err" title={t('loadError')} className="mt-6" />}
      {marks && taxKinds.length > 0 && <TaxDeadlineMutes kinds={taxKinds} muted={[...marks.muted]} canEdit={role !== 'viewer'} />}
    </div>
  );
}
