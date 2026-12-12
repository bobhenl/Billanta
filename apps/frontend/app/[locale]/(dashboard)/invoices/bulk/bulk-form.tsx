'use client';

import { useMemo, useState, useTransition } from 'react';
import { Loader2, Search, Star } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Banner } from '@/components/banner';
import { DraftNotice } from '@/components/draft-notice';
import { useDashboardDraft } from '@/lib/use-persisted-draft';
import { buttonClass, inputClass } from '@/components/modal';
import { toast } from '@/components/toaster';
import { useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { partyIdLabeler } from '@/lib/country-ui';
import type { Contact } from '../new/types';
import { templateSealed, type SavedTemplateRow } from '../templates/template-gallery';
import { bulkInvoice } from '../templates/actions';
import { useVault } from '@/components/vault/vault-provider';
import { sealTemplateCopies } from '@/lib/vault/amounts';

const MAX_CONTACTS = 200;

export function BulkForm({
  templates,
  contacts,
  initialTemplateId,
  country = 'CZ'
}: {
  templates: SavedTemplateRow[];
  contacts: (Contact & { isStarred?: boolean })[];
  initialTemplateId: string | null;
  /** The company's tax country, for the ID label. */
  country?: string;
}) {
  const t = useTranslations('bulk');
  const tDoc = useTranslations('doc');
  const tSealed = useTranslations('vault.amounts');
  const locale = useLocale();
  const tEditor = useTranslations('contacts.editor');
  const idLabel = partyIdLabeler(country, locale, { ico: tEditor('companyId'), dic: tEditor('vatId') });
  const router = useRouter();
  const [templateId, setTemplateId] = useState(initialTemplateId ?? templates[0]?.id ?? '');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [issueDate, setIssueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [issue, setIssue] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const { key, requestUnlock } = useVault();
  const draft = useDashboardDraft('bulk', null, {
    state: { day: new Date().toISOString().slice(0, 10), templateId, query, selected: [...selected], issueDate, issue },
    hasContent: (d) => d.selected.length > 0,
    onRestore: (d) => {
      // A template picked in the URL ("Hromadně" on a template) wins over the stored one.
      if (!initialTemplateId && templates.some((tpl) => tpl.id === d.templateId)) setTemplateId(d.templateId);
      setQuery(d.query);
      setSelected(new Set(d.selected.filter((id) => contacts.some((c) => c.id === id))));
      if (d.day === new Date().toISOString().slice(0, 10)) setIssueDate(d.issueDate);
      setIssue(d.issue);
    }
  });

  const template = templates.find((tpl) => tpl.id === templateId) ?? null;
  const net = useMemo(
    () =>
      (template?.lineItems ?? []).reduce(
        (sum, i) => sum + Number(i.quantity) * Number(i.unitPrice) * (1 - Number(i.discountPercent ?? 0) / 100),
        0
      ),
    [template]
  );
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency: template?.currency || 'CZK' });

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? contacts.filter((c) => [c.legalName, c.ico, c.email, c.addressCity].some((v) => v?.toLowerCase().includes(q)))
      : contacts;
    return [...list].sort((a, b) => Number(Boolean(b.isStarred)) - Number(Boolean(a.isStarred)) || a.legalName.localeCompare(b.legalName, locale));
  }, [contacts, query, locale]);

  const allVisibleSelected = visible.length > 0 && visible.every((c) => selected.has(c.id));
  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleAll = () =>
    setSelected((current) => {
      const next = new Set(current);
      for (const c of visible) {
        if (allVisibleSelected) next.delete(c.id);
        else next.add(c.id);
      }
      return next;
    });

  const submit = () => {
    setError(null);
    if (!template) return setError(t('errors.template'));
    const sealed = templateSealed(template.lineItems);
    // Each draft is sealed here under its own key; issuing stays a click per document.
    if (sealed && issue) return setError(tSealed('bulkSealedDrafts'));
    if (selected.size === 0) return setError(t('errors.contacts'));
    if (selected.size > MAX_CONTACTS) return setError(t('errors.tooMany', { max: MAX_CONTACTS }));
    start(async () => {
      const vaultKey = sealed ? (key ?? (await requestUnlock())) : null;
      if (sealed && !vaultKey) return setError(tSealed('bulkSealed'));
      let copies;
      try {
        copies = vaultKey
          ? await sealTemplateCopies(
              vaultKey,
              {
                noteAbove: template.noteAbove,
                noteBelow: template.noteBelow,
                lineItems: template.lineItems.map((i) => ({
                  description: i.description,
                  quantity: Number(i.quantity),
                  unitPrice: Number(i.unitPrice),
                  vatRate: i.vatRate == null ? null : Number(i.vatRate),
                  discountPercent: Number(i.discountPercent ?? 0),
                  encAmounts: i.encAmounts
                }))
              },
              [...selected]
            )
          : undefined;
      } catch {
        return setError(tSealed('bulkSealed'));
      }
      const result = await bulkInvoice(template.id, [...selected], issueDate, issue, copies);
      if (!result.ok) {
        setError(t('errors.failed', { reason: result.error }));
        return;
      }
      draft.clear();
      toast({ text: issue ? t('doneIssued', { count: result.data.count }) : t('doneDrafts', { count: result.data.count }), tone: 'ok' });
      router.push('/invoices');
    });
  };

  const label = 'text-xs font-bold uppercase tracking-wider text-muted-foreground';

  return (
    <div className="mt-6 space-y-4">
      <DraftNotice draft={draft} kind="bulk" />
      <section className="rounded-xl border border-border bg-card p-4">
        <h2 className={label}>{t('step1')}</h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {templates.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => setTemplateId(tpl.id)}
              aria-pressed={tpl.id === templateId}
              className={cn(
                'rounded-lg border p-3 text-left transition-colors',
                tpl.id === templateId ? 'border-primary bg-accent/50 ring-2 ring-primary/20' : 'border-border hover:border-primary/50'
              )}
            >
              <span className="block truncate font-bold">{tpl.name}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {tDoc(`type.${tpl.documentType}`)} · {t('itemsCount', { count: tpl.lineItems.length })}
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className={label}>{t('step2')}</h2>
          <span className="text-sm font-semibold text-primary">{t('selectedCount', { count: selected.size })}</span>
        </div>
        <div className="relative mt-3">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input type="search" className={cn(inputClass, 'h-10 pl-9')} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('search')} aria-label={t('search')} />
        </div>
        {contacts.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">{t('noContacts')}</p>
        ) : (
          <>
            <label className="mt-3 flex items-center gap-2 border-b border-border pb-2 text-sm font-semibold">
              <input type="checkbox" checked={allVisibleSelected} onChange={toggleAll} className="h-4 w-4 accent-primary" />
              {t('selectAll', { count: visible.length })}
            </label>
            <ul className="max-h-80 divide-y divide-border overflow-y-auto">
              {visible.map((c) => (
                <li key={c.id}>
                  <label className="flex cursor-pointer items-center gap-3 py-2 text-sm hover:bg-secondary/50">
                    <input type="checkbox" checked={selected.has(c.id)} onChange={() => toggle(c.id)} className="h-4 w-4 accent-primary" />
                    {c.isStarred && <Star className="h-3.5 w-3.5 shrink-0 fill-warning text-warning" aria-hidden="true" />}
                    <span className="min-w-0 flex-1 truncate font-medium">{c.legalName}</span>
                    <span className="hidden shrink-0 text-xs text-muted-foreground sm:block">
                      {[c.ico && `${idLabel('ico', c.addressCountry)} ${c.ico}`, c.email ?? t('noEmail')].filter(Boolean).join(' · ')}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="rounded-xl border border-border bg-card p-4">
        <h2 className={label}>{t('step3')}</h2>
        <div className="mt-3 flex flex-wrap items-end gap-4">
          <label className="block text-sm">
            <span className="mb-1 block text-xs font-semibold text-muted-foreground">{t('issueDate')}</span>
            <input type="date" className={cn(inputClass, 'h-10 w-44 max-w-full')} value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
          </label>
          <label className="flex h-10 items-center gap-2.5 text-sm font-medium">
            <input type="checkbox" checked={issue} onChange={(e) => setIssue(e.target.checked)} className="h-4 w-4 accent-primary" />
            {t('issueNow')}
          </label>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <p className="text-sm">
            {template && templateSealed(template.lineItems)
              ? tSealed('bulkSealed')
              : t.rich('summary', {
                  count: selected.size,
                  total: money.format(net * selected.size),
                  b: (chunks) => <strong>{chunks}</strong>
                })}
          </p>
          <button type="button" className={cn(buttonClass.primary, 'w-full sm:w-auto')} disabled={busy || selected.size === 0 || !template} onClick={submit}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {issue ? t('submitIssue', { count: selected.size }) : t('submitDrafts', { count: selected.size })}
          </button>
        </div>
        {error && (
          <Banner tone="err" className="anim-fade mt-3">
            {error}
          </Banner>
        )}
      </section>
    </div>
  );
}
