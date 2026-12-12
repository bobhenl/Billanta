'use client';

import { useMemo, useState, useTransition } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { currencyOptionLabel, invoiceCurrencyOptions, isSealed, vatRatesOn } from '@faktur/cz-compliance';
import { Banner } from '@/components/banner';
import { DraftNotice } from '@/components/draft-notice';
import { useDashboardDraft } from '@/lib/use-persisted-draft';
import { buttonClass, inputClass } from '@/components/modal';
import { toast } from '@/components/toaster';
import { useRouter } from '@/i18n/navigation';
import { useActionError } from '@/lib/use-action-error';
import { cn } from '@/lib/utils';
import type { Contact } from '../new/types';
import { createRecurring, updateRecurring, type RecurringInput } from './actions';
import { type IntervalKind, type RecurringMode, type RecurringSchedule } from './types';

const INTERVALS: IntervalKind[] = ['monthly', 'quarterly', 'yearly', 'everyN', 'weekly'];
type EndKind = 'never' | 'date' | 'count';

interface ItemRow {
  key: number;
  description: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  vatRate: string;
  discountPercent: string;
}

export interface RecurringFormStart {
  contactId: string | null;
  currency: string | null;
  dueInDays: number | null;
  items: { description: string; quantity: number; unit?: string | null; unitPrice: number; vatRate: number | null; discountPercent?: number | null }[];
}

export interface RecurringFormContext {
  country: string;
  vatPayer: boolean;
  home: string;
  defaultDueDays: number;
  today: string;
}

const num = (v: string) => Number(v.replace(',', '.'));

/**
 * Create or edit a schedule. The items are a short list of their own rather
 * than the invoice form's editor: a schedule has no dates, numbers or
 * payment details to show, only what repeats.
 */
export function RecurringForm({
  contacts,
  context,
  start,
  schedule
}: {
  contacts: Contact[];
  context: RecurringFormContext;
  start: RecurringFormStart | null;
  /** Edit mode. */
  schedule?: RecurringSchedule;
}) {
  const t = useTranslations('recurring');
  const locale = useLocale();
  const router = useRouter();
  const actionError = useActionError();
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  // Encrypted items stay as they are: the form can't show them, so it doesn't send them back.
  const sealedItems = Boolean(
    schedule && (schedule.encAmounts || schedule.lineItemsSnapshot.some((i) => isSealed(i.description) || i.encAmounts))
  );

  const [contactId, setContactId] = useState(schedule?.contactId ?? start?.contactId ?? '');
  const [currency, setCurrency] = useState(schedule?.currency ?? start?.currency ?? context.home);
  const [interval, setIntervalKind] = useState<IntervalKind>(
    schedule ? (schedule.frequency === 'monthly' && schedule.intervalCount > 1 ? 'everyN' : schedule.frequency) : 'monthly'
  );
  const [everyN, setEveryN] = useState(String(schedule && schedule.intervalCount > 1 ? schedule.intervalCount : 2));
  const [startDate, setStartDate] = useState(schedule ? schedule.startDate.slice(0, 10) : context.today);
  const [endKind, setEndKind] = useState<EndKind>(schedule?.endDate ? 'date' : schedule?.maxRuns ? 'count' : 'never');
  const [endDate, setEndDate] = useState(schedule?.endDate?.slice(0, 10) ?? '');
  const [maxRuns, setMaxRuns] = useState(String(schedule?.maxRuns ?? 12));
  const [dueInDays, setDueInDays] = useState(
    schedule?.dueInDays != null ? String(schedule.dueInDays) : start?.dueInDays != null ? String(start.dueInDays) : ''
  );
  const [mode, setMode] = useState<RecurringMode>(schedule?.mode ?? 'draft');

  const vatRates = useMemo(() => vatRatesOn(context.country, startDate || context.today).map(String), [context.country, startDate, context.today]);
  const defaultVat = context.vatPayer ? (vatRates.length ? String(Math.max(...vatRates.map(Number))) : '0') : '';
  const toRow = (i: RecurringFormStart['items'][number], key: number): ItemRow => ({
    key,
    description: i.description,
    quantity: String(i.quantity),
    unit: i.unit ?? '',
    unitPrice: String(i.unitPrice),
    vatRate: i.vatRate == null ? (context.vatPayer ? defaultVat : '') : String(i.vatRate),
    discountPercent: String(i.discountPercent ?? 0)
  });
  const blankRow = (key: number): ItemRow => ({ key, description: '', quantity: '1', unit: '', unitPrice: '', vatRate: defaultVat, discountPercent: '0' });
  const initialItems = sealedItems
    ? []
    : schedule
      ? schedule.lineItemsSnapshot.map((i, k) =>
          toRow({ ...i, quantity: Number(i.quantity), unitPrice: Number(i.unitPrice), vatRate: i.vatRate == null ? null : Number(i.vatRate), discountPercent: Number(i.discountPercent ?? 0) }, k)
        )
      : (start?.items ?? []).map(toRow);
  const [items, setItems] = useState<ItemRow[]>(initialItems.length || sealedItems ? initialItems : [blankRow(0)]);
  const [nextKey, setNextKey] = useState(items.length + 1);
  // A copy of an invoice (`?from=`) starts fresh; encrypted items are never kept in plain text.
  const draft = useDashboardDraft('recurring', schedule?.id, {
    state: { contactId, currency, interval, everyN, startDate, endKind, endDate, maxRuns, dueInDays, mode, items: items.map(({ key: _key, ...row }) => row) },
    enabled: !start && !sealedItems,
    onRestore: (d) => {
      if (!d.contactId || contacts.some((c) => c.id === d.contactId)) setContactId(d.contactId);
      setCurrency(d.currency);
      setIntervalKind(d.interval);
      setEveryN(d.everyN);
      setStartDate(d.startDate);
      setEndKind(d.endKind);
      setEndDate(d.endDate);
      setMaxRuns(d.maxRuns);
      setDueInDays(d.dueInDays);
      setMode(d.mode);
      if (d.items.length) {
        setItems(d.items.map((row, k) => ({ ...row, key: k })));
        setNextKey(d.items.length + 1);
      }
    }
  });

  const contact = contacts.find((c) => c.id === contactId) ?? null;
  const contactEmail = contact?.email?.trim() ?? '';
  const emailMissing = Boolean(contact) && !contactEmail;
  const emailUnreadable = isSealed(contactEmail);

  const currencies = invoiceCurrencyOptions(context.home, locale, currency);
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency: currency || context.home });
  const total = items.reduce((sum, i) => {
    const net = num(i.quantity || '0') * num(i.unitPrice || '0') * (1 - num(i.discountPercent || '0') / 100);
    return sum + net * (1 + (i.vatRate === '' ? 0 : num(i.vatRate)) / 100);
  }, 0);

  const update = (key: number, patch: Partial<ItemRow>) => setItems((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const addRow = () => {
    setItems((rows) => [...rows, blankRow(nextKey)]);
    setNextKey((k) => k + 1);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!contactId) return setError(t('form.errors.contact'));
    const lineItems = items
      .filter((i) => i.description.trim())
      .map((i) => ({
        description: i.description.trim(),
        quantity: num(i.quantity || '1'),
        unit: i.unit.trim() || null,
        unitPrice: num(i.unitPrice || '0'),
        vatRate: i.vatRate === '' ? null : num(i.vatRate),
        discountPercent: num(i.discountPercent || '0')
      }));
    if (!sealedItems && lineItems.length === 0) return setError(t('form.errors.items'));
    if (lineItems.some((i) => !(i.quantity > 0) || !(i.unitPrice >= 0) || Number.isNaN(i.discountPercent))) return setError(t('form.errors.numbers'));
    const n = Number(everyN);
    if (interval === 'everyN' && !(Number.isInteger(n) && n >= 2 && n <= 36)) return setError(t('form.errors.everyN'));
    if (endKind === 'date' && !endDate) return setError(t('form.errors.endDate'));
    const runs = Number(maxRuns);
    if (endKind === 'count' && !(Number.isInteger(runs) && runs >= 1 && runs <= 1000)) return setError(t('form.errors.maxRuns'));
    const due = dueInDays.trim() === '' ? null : Number(dueInDays);
    if (due !== null && !(Number.isInteger(due) && due >= 0 && due <= 365)) return setError(t('form.errors.dueInDays'));

    const input: RecurringInput = {
      contactId,
      frequency: interval === 'everyN' ? 'monthly' : interval,
      intervalCount: interval === 'everyN' ? n : 1,
      startDate,
      endDate: endKind === 'date' ? endDate : null,
      maxRuns: endKind === 'count' ? runs : null,
      dueInDays: due,
      mode,
      currency,
      ...(sealedItems ? {} : { lineItems })
    };
    startTransition(async () => {
      const result = schedule ? await updateRecurring(schedule.id, input) : await createRecurring(input);
      if (!result.ok) {
        setError(t.has(`errors.${result.error}`) ? t(`errors.${result.error}` as 'errors.start_in_past') : actionError(result.error, t('errors.generic')));
        return;
      }
      draft.clear();
      toast({ text: schedule ? t('form.saved') : t('form.created'), tone: 'ok' });
      router.push(`/invoices/recurring/${result.data.id}`);
    });
  };

  const sortedContacts = useMemo(
    () => [...contacts].sort((a, b) => Number(Boolean(b.isStarred)) - Number(Boolean(a.isStarred)) || a.legalName.localeCompare(b.legalName, locale)),
    [contacts, locale]
  );
  const label = 'block text-sm font-semibold';

  return (
    <form onSubmit={submit} className="mt-6 space-y-6">
      <DraftNotice draft={draft} kind="recurring" />
      <section className="space-y-4 rounded-xl border border-border bg-card p-4 sm:p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>
            {t('form.contact')}
            <select className={cn(inputClass, 'mt-1')} value={contactId} onChange={(e) => setContactId(e.target.value)} required>
              <option value="">{t('form.contactPick')}</option>
              {sortedContacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {isSealed(c.legalName) ? t('form.sealedContact') : c.legalName}
                  {c.ico ? ` (${c.ico})` : ''}
                </option>
              ))}
            </select>
          </label>
          <label className={label}>
            {t('form.currency')}
            <select className={cn(inputClass, 'mt-1')} value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {currencies.map((c) => (
                <option key={c} value={c}>
                  {currencyOptionLabel(c, locale)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {contacts.length === 0 && <p className="text-sm text-muted-foreground">{t('form.noContacts')}</p>}
      </section>

      <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <h2 className="font-bold">{t('form.items')}</h2>
        {sealedItems ? (
          <Banner tone="info" className="mt-3">
            {t('form.sealedItems')}
          </Banner>
        ) : (
          <>
            <div className="mt-3 space-y-3">
              {items.map((row, idx) => (
                <div key={row.key} className="grid grid-cols-6 gap-2 rounded-lg border border-border p-3 sm:grid-cols-12">
                  <label className="col-span-6 text-xs font-semibold text-muted-foreground sm:col-span-12">
                    {t('form.item.description')}
                    <input
                      className={cn(inputClass, 'mt-1')}
                      value={row.description}
                      maxLength={500}
                      onChange={(e) => update(row.key, { description: e.target.value })}
                      aria-label={`${t('form.item.description')} ${idx + 1}`}
                    />
                  </label>
                  <label className="col-span-2 text-xs font-semibold text-muted-foreground sm:col-span-2">
                    {t('form.item.quantity')}
                    <input className={cn(inputClass, 'mt-1')} inputMode="decimal" value={row.quantity} onChange={(e) => update(row.key, { quantity: e.target.value })} />
                  </label>
                  <label className="col-span-2 text-xs font-semibold text-muted-foreground sm:col-span-2">
                    {t('form.item.unit')}
                    <input className={cn(inputClass, 'mt-1')} maxLength={16} value={row.unit} onChange={(e) => update(row.key, { unit: e.target.value })} />
                  </label>
                  <label className="col-span-2 text-xs font-semibold text-muted-foreground sm:col-span-3">
                    {t('form.item.unitPrice')}
                    <input className={cn(inputClass, 'mt-1')} inputMode="decimal" value={row.unitPrice} onChange={(e) => update(row.key, { unitPrice: e.target.value })} />
                  </label>
                  {context.vatPayer && (
                    <label className="col-span-3 text-xs font-semibold text-muted-foreground sm:col-span-2">
                      {t('form.item.vatRate')}
                      <select className={cn(inputClass, 'mt-1')} value={row.vatRate} onChange={(e) => update(row.key, { vatRate: e.target.value })}>
                        {[...new Set([...vatRates, row.vatRate])].filter(Boolean).map((r) => (
                          <option key={r} value={r}>
                            {r} %
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label className={cn('text-xs font-semibold text-muted-foreground', context.vatPayer ? 'col-span-2 sm:col-span-2' : 'col-span-3 sm:col-span-4')}>
                    {t('form.item.discount')}
                    <input className={cn(inputClass, 'mt-1')} inputMode="decimal" value={row.discountPercent} onChange={(e) => update(row.key, { discountPercent: e.target.value })} />
                  </label>
                  <div className="col-span-1 flex items-end justify-end">
                    <button
                      type="button"
                      className={buttonClass.ghost}
                      disabled={items.length === 1}
                      onClick={() => setItems((rows) => rows.filter((r) => r.key !== row.key))}
                      aria-label={t('form.item.remove')}
                      title={t('form.item.remove')}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <button type="button" className={buttonClass.secondary} onClick={addRow} disabled={items.length >= 200}>
                <Plus className="h-4 w-4" />
                {t('form.item.add')}
              </button>
              <p className="text-sm">
                {t('form.total')} <span className="font-bold tabular-nums">{money.format(total)}</span>
              </p>
            </div>
          </>
        )}
      </section>

      <section className="space-y-4 rounded-xl border border-border bg-card p-4 sm:p-5">
        <h2 className="font-bold">{t('form.schedule')}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>
            {t('form.interval')}
            <select className={cn(inputClass, 'mt-1')} value={interval} onChange={(e) => setIntervalKind(e.target.value as IntervalKind)}>
              {INTERVALS.map((k) => (
                <option key={k} value={k}>
                  {t(`form.intervals.${k}`)}
                </option>
              ))}
            </select>
          </label>
          {interval === 'everyN' && (
            <label className={label}>
              {t('form.everyN')}
              <input className={cn(inputClass, 'mt-1')} type="number" min={2} max={36} value={everyN} onChange={(e) => setEveryN(e.target.value)} />
            </label>
          )}
          <label className={label}>
            {t('form.startDate')}
            <input
              className={cn(inputClass, 'mt-1')}
              type="date"
              required
              min={schedule && startDate === schedule.startDate.slice(0, 10) ? undefined : context.today}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
            <span className="mt-1 block text-xs font-normal text-muted-foreground">{t('form.startHint')}</span>
          </label>
          <label className={label}>
            {t('form.dueInDays')}
            <input
              className={cn(inputClass, 'mt-1')}
              type="number"
              min={0}
              max={365}
              placeholder={String(context.defaultDueDays)}
              value={dueInDays}
              onChange={(e) => setDueInDays(e.target.value)}
            />
            <span className="mt-1 block text-xs font-normal text-muted-foreground">{t('form.dueHint', { days: context.defaultDueDays })}</span>
          </label>
        </div>
        <fieldset>
          <legend className={label}>{t('form.end')}</legend>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {(['never', 'date', 'count'] as const).map((k) => (
              <label key={k} className="inline-flex items-center gap-2">
                <input type="radio" name="end" checked={endKind === k} onChange={() => setEndKind(k)} />
                {t(`form.ends.${k}`)}
              </label>
            ))}
          </div>
          {endKind === 'date' && (
            <input className={cn(inputClass, 'mt-2 max-w-xs')} type="date" min={startDate} value={endDate} onChange={(e) => setEndDate(e.target.value)} aria-label={t('form.ends.date')} />
          )}
          {endKind === 'count' && (
            <input className={cn(inputClass, 'mt-2 max-w-xs')} type="number" min={1} max={1000} value={maxRuns} onChange={(e) => setMaxRuns(e.target.value)} aria-label={t('form.ends.count')} />
          )}
        </fieldset>
      </section>

      <section className="space-y-3 rounded-xl border border-border bg-card p-4 sm:p-5">
        <h2 className="font-bold">{t('form.mode')}</h2>
        {(['draft', 'auto'] as const).map((m) => (
          <label key={m} className={cn('flex gap-3 rounded-lg border p-3 text-sm', mode === m ? 'border-primary bg-accent/40' : 'border-border')}>
            <input type="radio" name="mode" className="mt-1" checked={mode === m} onChange={() => setMode(m)} />
            <span>
              <span className="block font-semibold">{t(`form.modes.${m}.label`)}</span>
              <span className="block text-muted-foreground">{t(`form.modes.${m}.hint`)}</span>
            </span>
          </label>
        ))}
        {mode === 'auto' && emailMissing && <Banner tone="warn">{t('form.noEmail')}</Banner>}
        {mode === 'auto' && emailUnreadable && <Banner tone="warn">{t('form.sealedEmail')}</Banner>}
        {mode === 'auto' && sealedItems && <Banner tone="warn">{t('form.autoSealed')}</Banner>}
      </section>

      {error && <Banner tone="err">{error}</Banner>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="submit" className={buttonClass.primary} disabled={busy}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {schedule ? t('form.save') : t('form.create')}
        </button>
      </div>
    </form>
  );
}
