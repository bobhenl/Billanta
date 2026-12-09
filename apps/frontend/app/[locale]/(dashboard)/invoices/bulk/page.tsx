import type { Metadata } from 'next';
import { ArrowLeft } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { InfoHint } from '@/components/info-hint';
import { Link } from '@/i18n/navigation';
import { buttonClass } from '@/lib/ui-classes';
import { apiFetch } from '@/lib/api-client';
import type { Contact } from '../new/types';
import type { SavedTemplateRow } from '../templates/template-gallery';
import { BulkForm } from './bulk-form';
import { writeGate } from '@/components/write-gate';
import { fetchTaxCountry } from '@/lib/tenant';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('bulk');
  return { title: t('title') };
}

/** Bulk invoicing: one document per chosen customer from a saved template (`?template=<id>` preselects it). */
export default async function BulkInvoicePage(props: { searchParams: Promise<{ template?: string }> }) {
  const searchParams = await props.searchParams;
  const gate = await writeGate('invoices', '/invoices', 'invoices.create');
  if (gate) return gate;
  const t = await getTranslations('bulk');
  const tTpl = await getTranslations('templates');
  const [templates, contacts, taxCountry] = await Promise.all([
    apiFetch<SavedTemplateRow[]>('/api/v1/invoice-templates').catch(() => [] as SavedTemplateRow[]),
    apiFetch<Contact[]>('/api/v1/contacts').catch(() => [] as Contact[]),
    fetchTaxCountry()
  ]);
  const initial = templates.find((tpl) => tpl.id === searchParams.template)?.id ?? templates[0]?.id ?? null;

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/invoices/templates" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" />
        {tTpl('title')}
      </Link>
      <InfoHint hint={t('lead')} className="mt-3">
        <h1 className="text-2xl font-extrabold tracking-tight">{t('title')}</h1>
      </InfoHint>
      {templates.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-border p-8 text-center">
          <p className="font-semibold">{t('noTemplates')}</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{t('noTemplatesHint')}</p>
          <Link href="/invoices/templates" className={`${buttonClass.primary} mt-4`}>
            {tTpl('title')}
          </Link>
        </div>
      ) : (
        <BulkForm templates={templates} contacts={contacts} initialTemplateId={initial} country={taxCountry} />
      )}
    </div>
  );
}
