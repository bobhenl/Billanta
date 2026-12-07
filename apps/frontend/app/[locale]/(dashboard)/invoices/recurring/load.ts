import { homeCurrencyForCountry } from '@faktur/cz-compliance';
import { notFound } from 'next/navigation';
import { apiFetch } from '@/lib/api-client';
import { fetchMyAccess, fetchTenant, hiddenSections, taxCountryOf } from '@/lib/tenant';
import type { Contact } from '../new/types';
import type { RecurringFormContext } from './recurring-form';

/** The module switched off or no access to the area: the pages don't exist for this member. */
export async function requireRecurringSection(): Promise<void> {
  const access = await fetchMyAccess().catch(() => null);
  if (hiddenSections(access).includes('recurring')) notFound();
}

/** Today in Prague, the day the backend's cron and its "start_in_past" check use. */
export function pragueToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

export async function loadRecurringFormData(): Promise<{ contacts: Contact[]; context: RecurringFormContext }> {
  const [tenant, contacts] = await Promise.all([
    fetchTenant().catch(() => null),
    apiFetch<Contact[]>('/api/v1/contacts').catch(() => [] as Contact[])
  ]);
  const country = taxCountryOf(tenant);
  return {
    contacts,
    context: {
      country,
      vatPayer: Boolean(tenant?.dicVatPayer),
      home: homeCurrencyForCountry(country),
      defaultDueDays: tenant?.defaultDueDays ?? 14,
      today: pragueToday()
    }
  };
}
