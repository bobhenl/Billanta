'use client';

import { useRef, useState, useTransition } from 'react';
import { CheckCircle2, FileSpreadsheet, Loader2, Upload } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { Banner } from '@/components/banner';
import { useCountryPrefs } from '@/components/country-prefs-provider';
import { toast } from '@/components/toaster';
import { Link, useRouter } from '@/i18n/navigation';
import { payoutPlatformsFor } from '@/lib/country-ui';
import { buttonClass, inputClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';
import { recordSelfBilled } from './actions';

/** Same order and ids as the backend's PAYOUT_PLATFORMS. */
const PLATFORMS = [
  { id: 'tebex', label: 'Tebex', model: 'mor' },
  { id: 'builtbybit', label: 'BuiltByBit', model: 'mor' },
  { id: 'voxel', label: 'voxel.shop', model: 'unclear' },
  { id: 'herohero', label: 'Herohero', model: 'direct' },
  { id: 'forendors', label: 'Forendors', model: 'direct' },
  { id: 'paddle', label: 'Paddle', model: 'mor' },
  { id: 'gumroad', label: 'Gumroad', model: 'mor' },
  { id: 'polar', label: 'Polar', model: 'mor' },
  { id: 'fastspring', label: 'FastSpring', model: 'mor' },
  { id: 'googleplay', label: 'Google Play', model: 'mor' },
  { id: 'appstore', label: 'App Store', model: 'mor' }
] as const;
type Platform = (typeof PLATFORMS)[number]['id'];

// App Store financial reports are tab-separated .txt files.
const FILE_ACCEPT = '.csv,.xlsx,.txt,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

type Totals = { gross: string; tax: string; fee: string; net: string };
type PlannedDoc = {
  period: string;
  currency: string;
  amount: string;
  date: string;
  description: string;
  note: string;
  rate: number | null;
  homeAmount: string | null;
};
type PlannedIncome = PlannedDoc & { type: 'income'; selfBilled: boolean; customer: { legalName: string } };
type PlannedExpense = PlannedDoc & { type: 'expense'; supplier: { legalName: string }; vatRate: number; reverseCharge: boolean };
type Group = { period: string; currency: string; rows: number; totals: Totals; income: PlannedIncome | null; expense: PlannedExpense | null };
type Preview = {
  platform: Platform;
  homeCurrency: string;
  rows: number;
  alreadyImported: number;
  skipped: { line: number; reason: string }[];
  groups: Group[];
  rates: { currency: string; day: string; rate: number | null; date: string | null; source: string | null }[];
  invoiceIds?: string[];
  expenseIds?: string[];
};

export type PendingSelfBilled = { id: string; platform: string; period: string; currency: string; amount: string };

const SKIP_REASONS = ['not_completed', 'withdrawal', 'payout_adjustment', 'duplicate_id', 'invalid_date', 'invalid_amount', 'invalid_currency', 'missing_id'] as const;
const KNOWN_ERRORS = [
  'payout_import_empty',
  'payout_import_unknown_platform',
  'payout_import_in_progress',
  'xls_unsupported',
  'xlsx_unreadable',
  'no_file',
  'invoice_number_taken',
  'payout_draft_not_found',
  'payout_draft_not_pending'
] as const;

export function PayoutImporter({
  canImport,
  canRecord,
  pending,
  country
}: {
  canImport: boolean;
  canRecord: boolean;
  pending: PendingSelfBilled[];
  /** The company's tax country: Herohero and Forendors are offered in CZ / SK only. */
  country: string;
}) {
  const platforms = payoutPlatformsFor(PLATFORMS, country, useCountryPrefs());
  const t = useTranslations('settings.payoutImports');
  const format = useFormatter();
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [platform, setPlatform] = useState<Platform>('tebex');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [result, setResult] = useState<Preview | null>(null);
  const [busy, setBusy] = useState<'preview' | 'import' | null>(null);

  const money = (amount: string | number, currency: string) => format.number(Number(amount), { style: 'currency', currency });
  const period = (p: string) => `${p.slice(5, 7)}/${p.slice(0, 4)}`;

  const errorText = (data: { error?: unknown; message?: unknown; missing?: string[]; headers?: string[] }) => {
    const code = typeof data.error === 'string' && /^[a-z_]+$/.test(data.error) ? data.error : typeof data.message === 'string' ? data.message : '';
    if (code === 'payout_import_unknown_columns') {
      return t('errors.payout_import_unknown_columns', {
        missing: (data.missing ?? []).map((f) => t(`fields.${f}`)).join(', '),
        headers: (data.headers ?? []).join(', ') || '–'
      });
    }
    return (KNOWN_ERRORS as readonly string[]).includes(code) ? t(`errors.${code}`) : t('errors.generic');
  };

  const send = async (dryRun: boolean): Promise<Preview> => {
    const body = new FormData();
    body.set('file', file!);
    body.set('platform', platform);
    const res = await fetch(`/api/payout-imports${dryRun ? '?dryRun=1' : ''}`, { method: 'POST', body });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(errorText(data));
    return data as Preview;
  };

  const check = async () => {
    if (!file) return;
    setBusy('preview');
    setPreview(null);
    setResult(null);
    try {
      setPreview(await send(true));
    } catch (e) {
      toast({ text: (e as Error).message, tone: 'err' });
    } finally {
      setBusy(null);
    }
  };

  const confirm = async () => {
    setBusy('import');
    try {
      setResult(await send(false));
      setPreview(null);
      setFile(null);
      if (fileInput.current) fileInput.current.value = '';
      router.refresh();
    } catch (e) {
      toast({ text: (e as Error).message, tone: 'err' });
    } finally {
      setBusy(null);
    }
  };

  const chosen = PLATFORMS.find((p) => p.id === platform)!;
  const documents = (preview?.groups ?? []).reduce((n, g) => n + (g.income ? 1 : 0) + (g.expense ? 1 : 0), 0);

  return (
    <div className="mt-6 space-y-6">
      {canImport && (
        <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
          <h2 className="text-sm font-bold">{t('platformLabel')}</h2>
          <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label={t('platformLabel')}>
            {platforms.map((p) => (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={platform === p.id}
                onClick={() => {
                  setPlatform(p.id);
                  setPreview(null);
                  setResult(null);
                }}
                className={cn(
                  'rounded-full border px-3 py-1.5 text-sm font-semibold transition-colors',
                  platform === p.id ? 'border-primary bg-primary/10 text-primary' : 'border-border hover:bg-accent'
                )}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="mt-4 rounded-lg bg-muted/50 p-3 text-sm">
            <p className="font-semibold">{t(`models.${chosen.model}`)}</p>
            <p className="mt-1 text-muted-foreground">{t(`platforms.${platform}.treatment`)}</p>
            <p className="mt-3 font-semibold">{t('howToTitle')}</p>
            <p className="mt-1 text-muted-foreground">{t(`platforms.${platform}.howTo`)}</p>
          </div>

          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
            <label className={cn(buttonClass.secondary, 'cursor-pointer')}>
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
              <span className="max-w-[16rem] truncate">{file ? file.name : t('chooseFile')}</span>
              <input
                ref={fileInput}
                type="file"
                accept={FILE_ACCEPT}
                className="sr-only"
                onChange={(e) => {
                  setFile(e.target.files?.[0] ?? null);
                  setPreview(null);
                  setResult(null);
                }}
              />
            </label>
            <button type="button" className={buttonClass.primary} disabled={!file || busy !== null} onClick={check}>
              {busy === 'preview' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="h-4 w-4" aria-hidden="true" />}
              {t('previewButton')}
            </button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{t('draftsOnly')}</p>
        </section>
      )}

      {preview && (
        <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
          <h2 className="text-sm font-bold">{t('previewTitle')}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t('summary', { rows: preview.rows, already: preview.alreadyImported, skipped: preview.skipped.length })}
          </p>
          {preview.skipped.length > 0 && (
            <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
              {SKIP_REASONS.map((reason) => {
                const lines = preview.skipped.filter((s) => s.reason === reason).map((s) => s.line);
                return lines.length > 0 ? <li key={reason}>{t(`skip.${reason}`, { lines: lines.slice(0, 12).join(', ') + (lines.length > 12 ? '…' : '') })}</li> : null;
              })}
            </ul>
          )}

          {preview.groups.length === 0 ? (
            <Banner tone="info" className="mt-4">
              {t('nothingNew')}
            </Banner>
          ) : (
            <div className="mt-4 space-y-4">
              {preview.groups.map((g) => (
                <div key={`${g.period}-${g.currency}`} className="rounded-lg border border-border p-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-bold">
                      {period(g.period)} · {g.currency}
                    </p>
                    <p className="text-xs text-muted-foreground">{t('payments', { n: g.rows })}</p>
                  </div>
                  <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4">
                    {(['gross', 'tax', 'fee', 'net'] as const).map((k) => (
                      <div key={k}>
                        <dt className="text-muted-foreground">{t(`totals.${k}`)}</dt>
                        <dd className="font-semibold tabular-nums">{money(g.totals[k], g.currency)}</dd>
                      </div>
                    ))}
                  </dl>
                  <ul className="mt-3 space-y-2">
                    {[g.income, g.expense].map((doc) =>
                      doc ? (
                        <li key={doc.type} className="rounded-md bg-muted/50 p-2 text-sm">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <span className="font-semibold">
                              {doc.type === 'income' ? (doc.selfBilled ? t('docIncomeSelfBilled') : t('docIncome')) : t('docExpense')}
                              {' – '}
                              {doc.type === 'income' ? doc.customer.legalName : doc.supplier.legalName}
                            </span>
                            <span className="font-bold tabular-nums">{money(doc.amount, g.currency)}</span>
                          </div>
                          <p className="mt-0.5 text-xs text-muted-foreground">{doc.description}</p>
                          {g.currency !== preview.homeCurrency && (
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {doc.rate !== null && doc.homeAmount !== null
                                ? t('rate', {
                                    rate: format.number(doc.rate, { maximumFractionDigits: 4 }),
                                    date: preview.rates.find((r) => r.currency === g.currency && r.day === doc.date)?.date ?? doc.date,
                                    home: money(doc.homeAmount, preview.homeCurrency)
                                  })
                                : t('rateMissing')}
                            </p>
                          )}
                          {doc.type === 'expense' && (
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {doc.reverseCharge ? t('reverseCharge', { rate: doc.vatRate }) : t('vatRate', { rate: doc.vatRate })}
                            </p>
                          )}
                          <p className="mt-1 text-xs">
                            <span className="font-semibold">{t('reviewNote')}: </span>
                            {doc.note}
                          </p>
                        </li>
                      ) : null
                    )}
                    {!g.income && !g.expense && <li className="text-xs text-muted-foreground">{t('noDocuments')}</li>}
                  </ul>
                </div>
              ))}
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className={buttonClass.primary} disabled={busy !== null || documents === 0} onClick={confirm}>
              {busy === 'import' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {t('confirm', { n: documents })}
            </button>
            <button type="button" className={buttonClass.ghost} disabled={busy !== null} onClick={() => setPreview(null)}>
              {t('cancel')}
            </button>
          </div>
        </section>
      )}

      {result && (
        <Banner tone="ok">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {t('done', { invoices: result.invoiceIds?.length ?? 0, expenses: result.expenseIds?.length ?? 0 })}
          </span>{' '}
          <Link href="/invoices" className="font-semibold underline">
            {t('openInvoices')}
          </Link>
          {' · '}
          <Link href="/expenses" className="font-semibold underline">
            {t('openExpenses')}
          </Link>
        </Banner>
      )}

      <PendingList pending={pending} canRecord={canRecord} money={money} period={period} errorText={errorText} />
    </div>
  );
}

function PendingList({
  pending,
  canRecord,
  money,
  period,
  errorText
}: {
  pending: PendingSelfBilled[];
  canRecord: boolean;
  money: (amount: string, currency: string) => string;
  period: (p: string) => string;
  errorText: (data: { error?: unknown }) => string;
}) {
  const t = useTranslations('settings.payoutImports.pending');
  const router = useRouter();
  const [numbers, setNumbers] = useState<Record<string, string>>({});
  const [pendingAction, startTransition] = useTransition();
  const label = (id: string) => PLATFORMS.find((p) => p.id === id)?.label ?? id;

  const record = (id: string) =>
    startTransition(async () => {
      const result = await recordSelfBilled(id, (numbers[id] ?? '').trim());
      if (!result.ok) {
        toast({ text: errorText({ error: result.error }), tone: 'err' });
        return;
      }
      toast({ text: t('recorded'), tone: 'ok' });
      router.refresh();
    });

  return (
    <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
      <h2 className="text-sm font-bold">{t('title')}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t('description')}</p>
      {pending.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">{t('empty')}</p>
      ) : (
        <ul className="mt-3 divide-y divide-border">
          {pending.map((p) => (
            <li key={p.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-semibold">
                  {label(p.platform)} · {period(p.period)}
                </p>
                <p className="text-xs text-muted-foreground tabular-nums">{money(p.amount, p.currency)}</p>
              </div>
              {canRecord && (
                <div className="flex gap-2">
                  <input
                    className={cn(inputClass, 'w-44')}
                    placeholder={t('numberPlaceholder')}
                    aria-label={t('numberLabel')}
                    maxLength={32}
                    value={numbers[p.id] ?? ''}
                    onChange={(e) => setNumbers((n) => ({ ...n, [p.id]: e.target.value }))}
                  />
                  <button
                    type="button"
                    className={buttonClass.secondary}
                    disabled={pendingAction || !(numbers[p.id] ?? '').trim()}
                    onClick={() => record(p.id)}
                  >
                    {t('record')}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
