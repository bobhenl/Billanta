import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { homeCurrencyForCountry } from '@faktur/cz-compliance';
import { fetchTenant, taxCountryOf, vatStatusOf } from '@/lib/tenant';
import { apiFetch, ApiError } from '@/lib/api-client';
import type { Expense } from '@/lib/expense-ui';
import { ExpenseForm, type SupplierOption } from '../../expense-form';
import { writeGate } from '@/components/write-gate';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('expenses.form');
  return { title: t('editTitle') };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditExpensePage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const gate = await writeGate('expenses', `/expenses/${params.id}`, 'expenses.create');
  if (gate) return gate;
  if (!UUID.test(params.id)) notFound();
  const [expense, suppliers, tenant] = await Promise.all([
    apiFetch<Expense>(`/api/v1/expenses/${params.id}`).catch((err) => {
      if (err instanceof ApiError && err.status === 404) notFound();
      throw err;
    }),
    apiFetch<SupplierOption[]>('/api/v1/contacts').catch(() => []),
    fetchTenant().catch(() => null)
  ]);
  return (
    <ExpenseForm
      expense={expense}
      suppliers={suppliers.map(({ id, legalName, ico }) => ({ id, legalName, ico }))}
      country={taxCountryOf(tenant)}
      home={homeCurrencyForCountry(taxCountryOf(tenant))}
      identified={vatStatusOf(tenant) === 'identified'}
    />
  );
}
