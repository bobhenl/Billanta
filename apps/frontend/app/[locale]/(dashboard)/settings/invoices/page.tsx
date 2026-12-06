import { homeCurrencyForCountry } from '@faktur/cz-compliance';
import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { redirect } from '@/i18n/navigation';
import { Banner } from '@/components/banner';
import { SettingsHeader } from '@/components/settings-header';
import { apiFetch, NotSignedInError } from '@/lib/api-client';
import { type BankAccount, bankAccountLine, canManage, fetchMayEditSettings, fetchBankAccounts, fetchMyAccess, fetchMyRole, fetchTenant, taxCountryOf, type TenantSettings } from '@/lib/tenant';
import { vatStatusOf } from '@/lib/vat-status';
import { featureLock } from '@/lib/usage';
import { formPrefs, loadContact } from '../../invoices/new/load';
import { RATE_CURRENCIES } from '../../invoices/new/types';
import type { UniformYear } from './exchange-rate-settings';
import { InvoiceFormSettings } from './invoice-form-settings';
import { settingsGate } from '@/components/settings-gate';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('settings.invoices');
  return { title: t('title') };
}

/** Settings → Invoices: tailor the invoice form to what this company actually fills in. */
export default async function InvoiceSettingsPage() {
  const gate = await settingsGate('invoices');
  if (gate) return gate;
  const locale = await getLocale();
  const t = await getTranslations('settings.invoices');

  let tenant: TenantSettings | null;
  let role: string | null;
  let accounts: BankAccount[];
  try {
    [tenant, role, accounts] = await Promise.all([fetchTenant(), fetchMyRole(), fetchBankAccounts().catch(() => [] as BankAccount[])]);
  } catch (error) {
    if (error instanceof NotSignedInError) redirect({ href: '/login', locale });
    return <Banner tone="err" title={t('loadError')} className="mt-6" />;
  }
  if (!tenant) return <Banner tone="err" title={t('loadError')} className="mt-6" />;
  const prefs = formPrefs(tenant.invoiceFormPrefs);
  // Jednotný kurz for last year (final) and this year (running), for the currencies the company deals in.
  const year = new Date().getFullYear();
  const currencies = [...new Set([...RATE_CURRENCIES, ...prefs.annualRates.map((r) => r.currency), ...(prefs.defaultCurrency ? [prefs.defaultCurrency] : [])])]
    .filter((c) => c !== 'CZK')
    .slice(0, 12);
  const [defaultContact, uniformRates, plan] = await Promise.all([
    loadContact(prefs.defaultContactId),
    apiFetch<{ years: UniformYear[] }>(`/api/v1/dashboard/fx-rates/uniform?years=${year - 1},${year}&currencies=${currencies.join(',')}`)
      .then((r) => r.years)
      .catch(() => null),
    fetchMyAccess()
      .then((a) => a.plan ?? null)
      .catch(() => null)
  ]);
  // Same rule as showsBrandCredit in the backend: only an enforced free plan must keep the line.
  const canHideCredit = !plan || !plan.enforced || plan.plan !== 'free';
  const remindersLock = featureLock(plan, 'auto_reminders');

  // Owners and admins, or a member with this settings section (Settings → Team).
  const editable = canManage(role) || (role !== null && (await fetchMayEditSettings('invoices')));
  return (
    <div className="mx-auto max-w-3xl">
      <SettingsHeader title={t('title')} description={t('description')} />
      {!editable && (
        <Banner tone="info" className="mt-4">
          {t('readOnly')}
        </Banner>
      )}
      <InvoiceFormSettings
        prefs={prefs}
        company={{
          locale: tenant.defaultLocale,
          dueDays: tenant.defaultDueDays,
          paymentMethod: tenant.defaultPaymentMethod,
          noteBelow: tenant.defaultNoteBelow
        }}
        defaultContact={defaultContact}
        bankAccounts={accounts.map((a) => ({ id: a.id, label: a.label, line: bankAccountLine(a) }))}
        vatPayer={tenant.dicVatPayer}
        vatStatus={vatStatusOf(tenant)}
        home={homeCurrencyForCountry(taxCountryOf(tenant))}
        country={taxCountryOf(tenant)}
        uniformRates={uniformRates}
        linkCompany={tenant.publicProfile?.slug || tenant.companyName}
        canHideCredit={canHideCredit}
        remindersLock={remindersLock}
        readOnly={!editable}
      />
    </div>
  );
}
