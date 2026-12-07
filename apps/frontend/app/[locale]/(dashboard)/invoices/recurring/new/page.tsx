import type { Metadata } from 'next';
import { ArrowLeft } from 'lucide-react';
import { isSealed } from '@faktur/cz-compliance';
import { getTranslations } from 'next-intl/server';
import { Banner } from '@/components/banner';
import { InfoHint } from '@/components/info-hint';
import { writeGate } from '@/components/write-gate';
import { Link } from '@/i18n/navigation';
import { apiFetch } from '@/lib/api-client';
import { UUID } from '../../new/load';
import type { InvoiceTemplate } from '../../new/types';
import { loadRecurringFormData, requireRecurringSection } from '../load';
import { RecurringForm, type RecurringFormStart } from '../recurring-form';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('recurring');
  return { title: t('newTitle') };
}

/**
 * A new schedule, empty or (`?from=<invoiceId>`, "Make recurring" on an
 * invoice) with that invoice's customer, currency, due term and items.
 */
export default async function NewRecurringPage(props: { searchParams: Promise<{ from?: string }> }) {
  const { from } = await props.searchParams;
  await requireRecurringSection();
  const gate = await writeGate('recurring', '/invoices/recurring', 'invoices.create');
  if (gate) return gate;
  const t = await getTranslations('recurring');
  const [{ contacts, context }, copy] = await Promise.all([
    loadRecurringFormData(),
    from && UUID.test(from) ? apiFetch<InvoiceTemplate>(`/api/v1/invoices/${from}/duplicate`).catch(() => null) : Promise.resolve(null)
  ]);
  // Encrypted amounts or texts only open in the invoice form; here the copy would carry placeholders.
  const sealedCopy = Boolean(copy && (copy.encAmounts || copy.items?.some((i) => i.encAmounts || isSealed(i.description))));
  const start: RecurringFormStart | null =
    copy && !sealedCopy
      ? {
          contactId: copy.contact?.id ?? null,
          currency: copy.currency ?? null,
          dueInDays: copy.dueInDays ?? null,
          items: (copy.items ?? []).map((i) => ({
            description: i.description,
            quantity: Number(i.quantity),
            unit: i.unit ?? null,
            unitPrice: Number(i.unitPrice),
            vatRate: i.vatRate == null ? null : Number(i.vatRate),
            discountPercent: Number(i.discountPercent ?? 0)
          }))
        }
      : null;

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/invoices/recurring" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" />
        {t('title')}
      </Link>
      <InfoHint hint={t('lead')} className="mt-3">
        <h1 className="text-2xl font-extrabold tracking-tight">{t('newTitle')}</h1>
      </InfoHint>
      {start && (
        <Banner tone="info" className="mt-4">
          {copy?.sourceNumber ? t('fromInvoice', { number: copy.sourceNumber }) : t('fromDraft')}
        </Banner>
      )}
      {sealedCopy && (
        <Banner tone="warn" className="mt-4">
          {t('fromSealed')}
        </Banner>
      )}
      <RecurringForm contacts={contacts} context={context} start={start} />
    </div>
  );
}
