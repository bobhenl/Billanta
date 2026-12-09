'use client';

import { useState, useTransition } from 'react';
import { Landmark, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { currencyOptionLabel, invoiceCurrencyOptions } from '@faktur/cz-compliance';
import { useRouter } from '@/i18n/navigation';
import { Modal, buttonClass, inputClass } from '@/components/modal';
import { InfoHint } from '@/components/info-hint';
import { toast } from '@/components/toaster';
import { cn } from '@/lib/utils';
import { type BankAccount, bankAccountLine } from '@/lib/bank-account';
import { deleteBankAccount, saveBankAccount } from '../actions';
import { BankCodeOptions } from '@/components/bank-code-options';
import { editAccount } from '@/lib/bank-account-input';

type Draft = { label: string; accountNumber: string; bankCode: string; iban: string; swift: string; currency: string };
const EMPTY: Draft = { label: '', accountNumber: '', bankCode: '', iban: '', swift: '', currency: '' };

/** Extra accounts besides the primary one – e.g. an EUR account used automatically on EUR invoices. */
export function BankAccounts({
  accounts,
  readOnly,
  homeCurrency,
  domestic = true
}: {
  accounts: BankAccount[];
  readOnly: boolean;
  homeCurrency: string;
  /** Czech / Slovak account number + bank code; a pack country pays by IBAN only (as the company form). */
  domestic?: boolean;
}) {
  const t = useTranslations('settings.company.accounts');
  const locale = useLocale();
  // The same list as the invoice form, so every invoice currency can get its own account; a code saved earlier stays pickable.
  const currencies = [...new Set([...invoiceCurrencyOptions(homeCurrency, locale), ...accounts.map((a) => a.currency ?? '').filter(Boolean)])];
  const router = useRouter();
  const [editing, setEditing] = useState<{ id: string | null; draft: Draft } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<BankAccount | null>(null);
  const [pending, start] = useTransition();

  const open = (a?: BankAccount) =>
    setEditing({
      id: a?.id ?? null,
      draft: a
        ? {
            label: a.label,
            accountNumber: a.accountNumber ?? '',
            bankCode: a.bankCode ?? '',
            iban: a.iban ?? '',
            swift: a.swift ?? '',
            currency: a.currency ?? ''
          }
        : EMPTY
    });

  const set = (key: keyof Draft, value: string) =>
    setEditing((e) => {
      if (!e) return e;
      const field = key === 'accountNumber' ? 'number' : key === 'bankCode' ? 'code' : key === 'iban' ? 'iban' : null;
      if (!field) return { ...e, draft: { ...e.draft, [key]: value } };
      const d = e.draft;
      const a = editAccount({ number: d.accountNumber, code: d.bankCode, iban: d.iban, swift: d.swift }, field, value);
      return { ...e, draft: { ...d, accountNumber: a.number, bankCode: a.code, iban: a.iban, swift: a.swift } };
    });

  const save = () => {
    if (!editing) return;
    const d = editing.draft;
    if (!d.iban.trim() && !(d.accountNumber.trim() && d.bankCode.trim())) {
      toast({ text: t(domestic ? 'needAccount' : 'needIban'), tone: 'err' });
      return;
    }
    start(async () => {
      const result = await saveBankAccount(editing.id, {
        label: d.label.trim(),
        account_number: d.accountNumber.trim() || null,
        bank_code: d.bankCode.trim() || null,
        iban: d.iban.trim() || null,
        swift: d.swift.trim().toUpperCase() || null,
        currency: d.currency || null
      });
      if (!result.ok) {
        toast({ text: `${t('saveFailed')}: ${result.error}`, tone: 'err' });
        return;
      }
      toast({ text: t('saved'), tone: 'ok' });
      setEditing(null);
      router.refresh();
    });
  };

  const remove = (a: BankAccount) =>
    start(async () => {
      const result = await deleteBankAccount(a.id);
      toast(result.ok ? { text: t('deleted'), tone: 'ok' } : { text: `${t('saveFailed')}: ${result.error}`, tone: 'err' });
      setConfirmDelete(null);
      if (result.ok) router.refresh();
    });

  const field = (key: keyof Draft, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}, className = '') => (
    <label className={`block text-sm ${className}`}>
      <span className="mb-1 block font-medium">{label}</span>
      <input className={inputClass} value={editing?.draft[key] ?? ''} onChange={(e) => set(key, e.target.value)}
        // Rendered inside the company <form>: Enter saves this account, not the whole form.
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            save();
          }
        }}
        {...extra}
      />
    </label>
  );

  return (
    <div id="bank-accounts" className="mt-5 scroll-mt-20 border-t border-border pt-4">
      <div className="flex items-center justify-between gap-3">
        <InfoHint hint={t('hint')} className="min-w-0">
          <h3 className="text-sm font-bold">{t('title')}</h3>
        </InfoHint>
        {!readOnly && (
          <button type="button" className={cn(buttonClass.secondary, 'shrink-0')} onClick={() => open()} title={t('add')} aria-label={t('add')}>
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">{t('add')}</span>
          </button>
        )}
      </div>

      {accounts.length > 0 && (
        <ul className="mt-3 divide-y divide-border rounded-lg border border-border">
          {accounts.map((a) => (
            <li key={a.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
              <Landmark className="h-4 w-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 font-semibold">
                  {a.label}
                  {a.currency && (
                    <span className="text-xs font-medium text-primary">
                      {t('autoFor', { currency: a.currency })}
                    </span>
                  )}
                </div>
                <div className="break-all font-mono text-xs text-muted-foreground">
                  {bankAccountLine(a)}
                  {a.accountNumber && a.iban ? ` · ${a.iban}` : ''}
                  {a.swift ? ` · ${a.swift}` : ''}
                </div>
              </div>
              {!readOnly && (
                <>
                  <button type="button" className={buttonClass.ghost} onClick={() => open(a)} title={t('edit')} aria-label={t('edit')}>
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button type="button" className={buttonClass.ghost} onClick={() => setConfirmDelete(a)} title={t('delete')} aria-label={t('delete')}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.id ? t('editTitle') : t('addTitle')}
        footer={
          <>
            <button type="button" className={buttonClass.secondary} onClick={() => setEditing(null)}>
              {t('cancel')}
            </button>
            <button type="button" className={buttonClass.primary} onClick={save} disabled={pending || !editing?.draft.label.trim()}>
              {pending && <Loader2 className="h-4 w-4 animate-spin" />}
              {t('save')}
            </button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-4">
          {field('label', t('label'), { placeholder: t('labelPlaceholder'), maxLength: 100, autoFocus: true }, 'sm:col-span-4')}
          {/* An account saved with a domestic number stays editable after a move abroad. */}
          {(domestic || editing?.draft.accountNumber) && (
            <>
              {field('accountNumber', t('accountNumber'), { placeholder: '123456789', maxLength: 17 }, 'sm:col-span-3')}
              {field('bankCode', t('bankCode'), { placeholder: '0100', maxLength: 4, inputMode: 'numeric', list: 'extra-bank-codes' }, 'sm:col-span-1')}
              <BankCodeOptions id="extra-bank-codes" />
            </>
          )}
          {field('iban', 'IBAN', { maxLength: 42 }, 'sm:col-span-3')}
          {field('swift', 'SWIFT / BIC', { maxLength: 11 }, 'sm:col-span-1')}
          <div className="block text-sm sm:col-span-4">
            <InfoHint hint={t('currencyHint')} className="mb-1">
              <span className="font-medium">{t('currency')}</span>
            </InfoHint>
            <select className={inputClass} aria-label={t('currency')} value={editing?.draft.currency ?? ''} onChange={(e) => set('currency', e.target.value)}>
              <option value="">{t('currencyNone')}</option>
              {currencies.map((c) => (
                <option key={c} value={c}>
                  {currencyOptionLabel(c, locale)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Modal>

      <Modal
        open={confirmDelete !== null}
        onClose={() => setConfirmDelete(null)}
        title={t('deleteTitle')}
        footer={
          <>
            <button type="button" className={buttonClass.secondary} onClick={() => setConfirmDelete(null)}>
              {t('cancel')}
            </button>
            <button type="button" className={buttonClass.danger} disabled={pending} onClick={() => confirmDelete && remove(confirmDelete)}>
              {t('delete')}
            </button>
          </>
        }
      >
        {t('deleteBody', { label: confirmDelete?.label ?? '' })}
      </Modal>
    </div>
  );
}
