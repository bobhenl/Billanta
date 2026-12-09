'use client';

import { useRef, useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, CloudDownload, Download, FileSpreadsheet, FileText, Hash, Loader2, Sparkles, Upload, Users } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Banner } from '@/components/banner';
import { useCountryPrefs } from '@/components/country-prefs-provider';
import { InfoHint } from '@/components/info-hint';
import { toast } from '@/components/toaster';
import { Link } from '@/i18n/navigation';
import { isLegacyCountry } from '@faktur/cz-compliance';
import { companyIdTerms, importSourcesFor, importTemplateCsv } from '@/lib/country-ui';
import { importApp, importAppsFor, type ImportApp } from '@/lib/import-apps';
import { cn } from '@/lib/utils';
import { updateCompany } from '../actions';
import { isSource, SOURCES, type Source } from './import-sources';


/** What the file import reads a column as (the backend's IMPORT_FIELDS), in the order the mapping editor lists them. */
const IMPORT_FIELDS = [
  'number', 'customer', 'issueDate', 'dueDate', 'taxableSupplyDate', 'totalNet', 'totalVat', 'totalGross', 'vatRate', 'currency',
  'status', 'paidDate', 'paidAmount', 'variableSymbol', 'documentType', 'ico', 'dic', 'vatId', 'email', 'phone', 'street', 'city',
  'postalCode', 'country', 'contactPerson', 'description', 'quantity', 'unit', 'unitPrice', 'lineVatRate', 'note', 'internalNote',
  'orderNumber', 'constantSymbol', 'paymentMethod', 'issuePlace', 'issuedBy', 'reverseCharge', 'reverseChargeCode', 'exchangeRate',
  'exchangeRateCnb', 'exchangeRateKind', 'exchangeRateDate'
] as const;
type ImportField = (typeof IMPORT_FIELDS)[number];

const FILE_ACCEPT = '.csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

type InvoiceSkip = { line: number; number: string; reason: string };
type InvoiceImportResult = {
  dryRun: boolean;
  invoices: number;
  contactsCreated: number;
  contactsMatched: number;
  byStatus: { issued: number; paid: number; cancelled: number };
  totals: Record<string, number>;
  dateFrom: string | null;
  dateTo: string | null;
  skipped: InvoiceSkip[];
  preview: { number: string; customer: string; issueDate: string; total: number; currency: string; status: string }[];
  originalPdfs?: { archived: number; missing: number };
  source?: { invoices: number; contacts: number };
  businessFilled?: string[];
  sellers?: { ico: string; name: string | null; invoices: number }[];
  sellerUpdate?: SellerUpdate;
  /** File imports: the tool the file looks like an export of. */
  detectedSource?: string | null;
  columns?: ImportColumn[];
  /** Required fields no column maps to; the preview is otherwise empty. */
  mappingRequired?: ('number' | 'customer' | 'amount')[];
  numbering?: NumberingSuggestion[];
  numberingAdopted?: string[];
};
type ImportColumn = { header: string; field: ImportField | null; samples: string[] };
type NumberingSuggestion = { documentType: string; pattern: string; current: string; nextNumber: string; existingDocuments: number };
type SellerUpdate = {
  invoiceNumber: string;
  issueDate: string;
  changes: { field: 'name' | 'dic' | 'address'; from: string | null; to: string }[];
  patch: Record<string, string | null>;
};
type ContactSkip = { line: number; reason: string; name: string };

const card = 'rounded-xl border border-border bg-card p-4 sm:p-5';
const button =
  'inline-flex h-10 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-sm font-semibold hover:bg-secondary disabled:opacity-60';
const primary =
  'inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60';

/**
 * "Stěhování" in three steps: how to export from the old system, contacts,
 * then invoice history (preview first, import on confirmation).
 */
export function MigrationWizard({
  readOnly,
  initialSource,
  initialApp,
  country = 'CZ',
  currency = 'CZK'
}: {
  readOnly: boolean;
  initialSource?: Source;
  /** A key of lib/import-apps (`?source=xero`). */
  initialApp?: string;
  /** The company's tax country: the Czech and Slovak apps are offered only there. */
  country?: string;
  currency?: string;
}) {
  const t = useTranslations('settings.import');
  const tIds = useTranslations('contacts.editor');
  const locale = useLocale();
  // Outside CZ / SK the hints and field names say the pack's ID names, not IČO / DIČ.
  const idTerms = companyIdTerms(country, locale, { ico: tIds('companyId'), dic: tIds('vatId') });
  const sources = importSourcesFor(SOURCES, country, useCountryPrefs());
  // The apps of the company's country come first as tabs; every other compared app is in "Another app".
  const { apps, home } = importAppsFor(country);
  const [appKey, setAppKey] = useState<string | null>(initialSource ? null : (importApp(initialApp)?.key ?? null));
  const [source, setSource] = useState<Source>(initialSource ?? (home > 0 ? 'excel' : sources[0] ?? 'excel'));
  const app = importApp(appKey);
  // An app with its own steps (Invoice Ninja) is that source; any other reads the neutral steps with its name.
  const shown: Source = app ? (app.source ?? 'excel') : source;
  const pick = (next: Source | ImportApp) => {
    if (typeof next === 'string') {
      setAppKey(null);
      setSource(next);
    } else setAppKey(next.key);
  };
  const homeApps = apps.slice(0, home).filter((a) => !a.source || !sources.includes(a.source));
  const tabSources = sources.filter((s) => !(home > 0 && s === 'excel'));
  const steps = app && !app.source ? appSteps(t, app) : (t.raw(`sources.${shown}.steps`) as string[]);

  const downloadTemplate = () => {
    const legacy = isLegacyCountry(country);
    const blob = new Blob(['﻿', importTemplateCsv(country, currency)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = legacy ? 'faktury-sablona.csv' : 'invoices-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mt-5 space-y-5">
      <section className={card}>
        <StepTitle n={1} title={t('step1.title')} hint={t(isLegacyCountry(country) ? 'step1.hint' : 'step1.hintGeneric')} />
        <div className="mt-3 flex flex-wrap gap-2" role="tablist">
          {homeApps.map((a) => (
            <SourceTab key={a.key} selected={a.key === appKey} onClick={() => pick(a)} label={a.name} />
          ))}
          {tabSources.map((s) => (
            <SourceTab key={s} selected={!app && s === source} onClick={() => pick(s)} label={t(`sources.${s}.name`)} />
          ))}
          {home > 0 && <SourceTab selected={!app && source === 'excel'} onClick={() => pick('excel')} label={t('sources.excel.name')} />}
        </div>
        <label className="mt-3 flex max-w-sm flex-col gap-1 text-sm font-semibold">
          {t('apps.other')}
          <select
            className="h-10 max-w-full rounded-lg border border-border bg-background px-3 font-normal"
            value={app && !homeApps.includes(app) ? app.key : ''}
            onChange={(e) => {
              const chosen = importApp(e.target.value);
              if (chosen) pick(chosen);
              else pick(sources[0] ?? 'excel');
            }}
          >
            <option value="">{t('apps.choose')}</option>
            {apps.slice(home).map((a) => (
              <option key={a.key} value={a.key}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-sm">
          {steps.map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>
        {shown === 'excel' && !app && (
          <button type="button" className={cn(button, 'mt-4')} onClick={downloadTemplate}>
            <Download className="h-4 w-4" />
            {t('template')}
          </button>
        )}
      </section>

      <ContactsStep readOnly={readOnly} idTerms={idTerms} />
      <InvoicesStep readOnly={readOnly} source={shown} idTerms={idTerms} />
    </div>
  );
}

/** The neutral export steps for an app we have no own steps for, by how far the importer knows its files. */
function appSteps(t: ReturnType<typeof useTranslations<'settings.import'>>, app: ImportApp): string[] {
  return [t('apps.step1', { app: app.name }), t(`apps.step2.${app.kind}`, { app: app.name }), t('apps.step3')];
}

function SourceTab({ selected, onClick, label }: { selected: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      onClick={onClick}
      className={cn(
        'rounded-full border px-3 py-1.5 text-sm font-semibold',
        selected ? 'border-primary bg-primary/10 text-primary' : 'border-border hover:bg-secondary'
      )}
    >
      {label}
    </button>
  );
}

function StepTitle({ n, title, hint }: { n: number; title: string; hint: string }) {
  return (
    <InfoHint hint={hint} rowClassName="flex items-center gap-2">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">{n}</span>
      <h2 className="font-bold">{title}</h2>
    </InfoHint>
  );
}

function FilePicker({ disabled, busy, label, onFile, accept = '.csv,text/csv' }: { disabled: boolean; busy: boolean; label: string; onFile: (file: File) => void; accept?: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onFile(file);
          e.target.value = '';
        }}
      />
      <button type="button" className={button} disabled={disabled || busy} onClick={() => input.current?.click()}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
        {label}
      </button>
    </>
  );
}

type IdTerms = { ico: string; dic: string } | null;

function ContactsStep({ readOnly, idTerms }: { readOnly: boolean; idTerms: IdTerms }) {
  const t = useTranslations('settings.import');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ created: number; updated: number; skipped: ContactSkip[] } | null>(null);

  const upload = async (file: File) => {
    setBusy(true);
    try {
      const body = new FormData();
      body.set('file', file);
      const res = await fetch('/api/contacts/import', { method: 'POST', body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ text: errorText(t, data.error), tone: 'err' });
        return;
      }
      setDone({ created: data.created ?? 0, updated: data.updated ?? 0, skipped: data.skipped ?? [] });
    } catch {
      toast({ text: t('errors.failed'), tone: 'err' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={card}>
      <StepTitle n={2} title={t('step2.title')} hint={idTerms ? t('step2.hintGeneric', { idLabel: idTerms.ico }) : t('step2.hint')} />
      <p className="mt-2 text-sm text-muted-foreground">{t('step2.lead')}</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <FilePicker disabled={readOnly} busy={busy} label={t('step2.upload')} onFile={upload} accept={FILE_ACCEPT} />
        {done && (
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-success">
            <Users className="h-4 w-4" />
            {t('step2.done', { created: done.created, updated: done.updated })}
          </span>
        )}
      </div>
      {done && done.skipped.length > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">{t('step2.skipped', { count: done.skipped.length })}</p>
      )}
    </section>
  );
}

/** What the preview was made from, so the confirmation imports the same thing. */
/** A pasted https://firma.bitfaktura.cz/invoices/ becomes firma.bitfaktura.cz. */
const bareHost = (value: string) => value.trimStart().replace(/^[a-z]+:\/\//i, '').replace(/^([^/?#]*\.[^/?#]*)[/?#].*$/, '$1');

type ImportRequest =
  | { kind: 'file'; file: File; mapping?: (ImportField | null)[] }
  | { kind: 'bitfaktura'; account: string; apiToken: string; sellerIco?: string }
  | { kind: 'fakturoid'; clientId: string; clientSecret: string; account: string; sellerIco?: string };

function InvoicesStep({ readOnly, source, idTerms }: { readOnly: boolean; source: Source; idTerms: IdTerms }) {
  const t = useTranslations('settings.import');
  const locale = useLocale();
  const [request, setRequest] = useState<ImportRequest | null>(null);
  const [account, setAccount] = useState('');
  const [apiToken, setApiToken] = useState('');
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  // The backend accepts a bare slug or a pasted app.fakturoid.cz URL, so no bareHost here.
  const [fakturoidAccount, setFakturoidAccount] = useState('');
  const [preview, setPreview] = useState<InvoiceImportResult | null>(null);
  const [result, setResult] = useState<InvoiceImportResult | null>(null);
  const [busy, setBusy] = useState<'preview' | 'import' | null>(null);
  // Continue the imported number row (see `numbering` in the preview).
  const [adoptNumbering, setAdoptNumbering] = useState(false);

  const send = async (req: ImportRequest, dryRun: boolean) => {
    let res: Response;
    if (req.kind === 'file') {
      const body = new FormData();
      body.set('file', req.file);
      if (req.mapping) body.set('mapping', JSON.stringify(req.mapping));
      if (!dryRun && adoptNumbering) body.set('adoptNumbering', '1');
      res = await fetch(`/api/invoices/import${dryRun ? '?dryRun=1' : ''}`, { method: 'POST', body });
    } else if (req.kind === 'fakturoid') {
      res = await fetch('/api/invoices/import/fakturoid', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          clientId: req.clientId,
          clientSecret: req.clientSecret,
          account: req.account,
          dryRun,
          ...(req.sellerIco ? { sellerIco: req.sellerIco } : {})
        })
      });
    } else {
      res = await fetch('/api/invoices/import/bitfaktura', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ account: req.account, apiToken: req.apiToken, dryRun, ...(req.sellerIco ? { sellerIco: req.sellerIco } : {}) })
      });
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(errorText(t, data.error));
    return data as InvoiceImportResult;
  };

  const check = async (req: ImportRequest) => {
    setBusy('preview');
    setResult(null);
    setPreview(null);
    setRequest(req);
    try {
      const found = await send(req, true);
      setPreview(found);
      // Switching the pattern is the default only while the company has no numbers of its own in the old one.
      setAdoptNumbering((found.numbering ?? []).length > 0 && (found.numbering ?? []).every((n) => n.existingDocuments === 0));
    } catch (e) {
      toast({ text: (e as Error).message, tone: 'err' });
    } finally {
      setBusy(null);
    }
  };

  const confirm = async () => {
    if (!request) return;
    setBusy('import');
    try {
      setResult(await send(request, false));
      setPreview(null);
      // The token and secret were needed for this import only; do not keep them around.
      setApiToken('');
      setClientSecret('');
      setRequest(null);
    } catch (e) {
      toast({ text: (e as Error).message, tone: 'err' });
    } finally {
      setBusy(null);
    }
  };

  // No new invoices, but new contacts or empty business details still worth bringing over.
  const hasExtra = (r: { contactsCreated: number; businessFilled?: string[] }) => r.contactsCreated > 0 || (r.businessFilled?.length ?? 0) > 0;
  const businessFields = (keys: string[]) =>
    [...new Set(keys.map((k) => (k.startsWith('address') ? 'address' : k)))]
      .map((k) => (idTerms && (k === 'ico' || k === 'dic') ? idTerms[k] : t(`step3.businessFields.${k}`)))
      .join(', ');
  const money = (amount: number, currency: string) =>
    new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount);
  const date = (iso: string) => new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(`${iso}T00:00:00`));

  return (
    <section className={card}>
      <StepTitle n={3} title={t('step3.title')} hint={t('step3.hint')} />
      <p className="mt-2 text-sm text-muted-foreground">{t('step3.lead')}</p>
      {source === 'bitfaktura' && (
        <form
          className="mt-3 grid gap-3 rounded-lg border border-border p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            if (account.trim() && apiToken.trim()) void check({ kind: 'bitfaktura', account: account.trim(), apiToken: apiToken.trim() });
          }}
        >
          <p className="text-sm text-muted-foreground sm:col-span-3">{t('step3.api.lead')}</p>
          <label className="grid gap-1 text-sm font-semibold">
            {t('step3.api.account')}
            <input
              className="h-10 rounded-lg border border-border bg-background px-3 font-normal"
              placeholder={t('step3.api.accountPlaceholder')}
              value={account}
              onChange={(e) => setAccount(bareHost(e.target.value))}
              autoComplete="off"
              maxLength={200}
            />
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            {t('step3.api.token')}
            <input
              className="h-10 rounded-lg border border-border bg-background px-3 font-normal"
              type="password"
              value={apiToken}
              onChange={(e) => setApiToken(e.target.value)}
              autoComplete="off"
              maxLength={200}
            />
          </label>
          <button type="submit" className={button} disabled={readOnly || busy !== null || !account.trim() || !apiToken.trim()}>
            {busy === 'preview' && request?.kind === 'bitfaktura' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CloudDownload className="h-4 w-4" />}
            {t('step3.api.load')}
          </button>
          <p className="text-xs text-muted-foreground sm:col-span-3">{t('step3.api.privacy')}</p>
        </form>
      )}
      {source === 'fakturoid' && (
        <form
          className="mt-3 grid gap-3 rounded-lg border border-border p-4 sm:grid-cols-2 sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            if (clientId.trim() && clientSecret.trim())
              void check({ kind: 'fakturoid', clientId: clientId.trim(), clientSecret: clientSecret.trim(), account: fakturoidAccount.trim() });
          }}
        >
          <p className="text-sm text-muted-foreground sm:col-span-2">{t('step3.fakturoid.lead')}</p>
          <label className="grid gap-1 text-sm font-semibold">
            {t('step3.fakturoid.clientId')}
            <input
              className="h-10 rounded-lg border border-border bg-background px-3 font-normal"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              maxLength={200}
            />
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            {t('step3.fakturoid.clientSecret')}
            <input
              className="h-10 rounded-lg border border-border bg-background px-3 font-normal"
              type="password"
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
              autoComplete="off"
              maxLength={200}
            />
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            {t('step3.fakturoid.account')}
            <input
              className="h-10 rounded-lg border border-border bg-background px-3 font-normal"
              placeholder={t('step3.fakturoid.accountPlaceholder')}
              value={fakturoidAccount}
              onChange={(e) => setFakturoidAccount(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              maxLength={200}
            />
            <span className="text-xs font-normal text-muted-foreground">{t('step3.fakturoid.accountHint')}</span>
          </label>
          <button type="submit" className={cn(button, 'sm:mb-6')} disabled={readOnly || busy !== null || !clientId.trim() || !clientSecret.trim()}>
            {busy === 'preview' && request?.kind === 'fakturoid' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CloudDownload className="h-4 w-4" />}
            {t('step3.api.load')}
          </button>
          <p className="text-xs text-muted-foreground sm:col-span-2">{t('step3.fakturoid.privacy')}</p>
        </form>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <FilePicker
          disabled={readOnly || busy === 'import'}
          busy={busy === 'preview' && request?.kind === 'file'}
          label={t('step3.upload')}
          onFile={(file) => void check({ kind: 'file', file })}
          accept={FILE_ACCEPT}
        />
        {request?.kind === 'file' && (
          <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
            <FileSpreadsheet className="h-4 w-4" />
            {request.file.name}
          </span>
        )}
      </div>

      {preview && (
        <div className="mt-4 space-y-3">
          {request?.kind === 'file' && preview.columns && (
            <p className="flex items-start gap-1.5 text-sm">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span>
                {preview.detectedSource && isSource(preview.detectedSource)
                  ? t('mapping.detected', { source: t(`sources.${preview.detectedSource}.name`) })
                  : importApp(preview.detectedSource)
                    ? t('mapping.detected', { source: importApp(preview.detectedSource)!.name })
                    : t('mapping.notDetected')}
              </span>
            </p>
          )}
          {request?.kind === 'file' && preview.columns && (
            <ColumnMapping
              key={`${request.file.name}-${request.file.size}-${request.file.lastModified}`}
              columns={preview.columns}
              missing={preview.mappingRequired ?? []}
              disabled={readOnly || busy !== null}
              idTerms={idTerms}
              onApply={(mapping) => void check({ ...request, mapping })}
            />
          )}
          {preview.source && (
            <p className="flex items-start gap-1.5 text-sm">
              {preview.skipped.length === 0 ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              )}
              <span>
                {t(source === 'fakturoid' ? 'step3.fakturoid.source' : 'step3.source', preview.source)}{' '}
                {preview.skipped.length === 0 ? t('step3.sourceAll') : t('step3.sourceSkipped', { count: preview.skipped.length })}
              </span>
            </p>
          )}
          {preview.mappingRequired && preview.mappingRequired.length > 0 ? null : preview.invoices === 0 && !hasExtra(preview) ? (
            <Banner tone="warn" title={t('step3.nothing')} />
          ) : preview.invoices === 0 ? (
            <div className="rounded-lg bg-secondary/60 p-4 text-sm">
              <p className="font-bold">{t('step3.extraOnly')}</p>
              <ul className="mt-2 space-y-1 text-muted-foreground">
                {preview.contactsCreated > 0 && <li>{t('step3.contacts', { created: preview.contactsCreated, matched: preview.contactsMatched })}</li>}
                {preview.businessFilled && preview.businessFilled.length > 0 && <li>{t('step3.business', { fields: businessFields(preview.businessFilled) })}</li>}
              </ul>
            </div>
          ) : (
            <div className="rounded-lg bg-secondary/60 p-4 text-sm">
              <p className="font-bold">{t('step3.summary', { count: preview.invoices })}</p>
              <ul className="mt-2 space-y-1 text-muted-foreground">
                {preview.dateFrom && preview.dateTo && <li>{t('step3.range', { from: date(preview.dateFrom), to: date(preview.dateTo) })}</li>}
                <li>{t('step3.statuses', preview.byStatus)}</li>
                <li>{t('step3.totals', { totals: Object.entries(preview.totals).map(([c, v]) => money(v, c)).join(' · ') || '–' })}</li>
                <li>{t('step3.contacts', { created: preview.contactsCreated, matched: preview.contactsMatched })}</li>
                {preview.businessFilled && preview.businessFilled.length > 0 && <li>{t('step3.business', { fields: businessFields(preview.businessFilled) })}</li>}
              </ul>
            </div>
          )}
          {preview.preview.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="py-1 pr-3 font-semibold">{t('step3.columns.number')}</th>
                    <th className="py-1 pr-3 font-semibold">{t('step3.columns.customer')}</th>
                    <th className="py-1 pr-3 font-semibold">{t('step3.columns.date')}</th>
                    <th className="py-1 pr-3 text-right font-semibold">{t('step3.columns.total')}</th>
                    <th className="py-1 font-semibold">{t('step3.columns.status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.preview.map((row) => (
                    <tr key={row.number} className="border-t border-border">
                      <td className="py-1.5 pr-3 font-mono text-xs">{row.number}</td>
                      <td className="py-1.5 pr-3">{row.customer}</td>
                      <td className="py-1.5 pr-3 whitespace-nowrap">{date(row.issueDate)}</td>
                      <td className="py-1.5 pr-3 text-right whitespace-nowrap"><span className="amount">{money(row.total, row.currency)}</span></td>
                      <td className="py-1.5">{t(`status.${row.status}`)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {preview.invoices > preview.preview.length && (
                <p className="mt-1 text-xs text-muted-foreground">{t('step3.more', { count: preview.invoices - preview.preview.length })}</p>
              )}
            </div>
          )}
          {request && request.kind !== 'file' && preview.sellers && preview.sellers.length > 1 && (
            <Banner tone="warn" title={t('step3.sellers.title', { count: preview.sellers.length })}>
              <p className="text-sm">{t(request.kind === 'fakturoid' ? 'step3.fakturoid.sellersLead' : 'step3.sellers.lead')}</p>
              <label className="mt-2 grid gap-1 text-sm font-semibold">
                {t('step3.sellers.choose')}
                <select
                  className="h-10 max-w-full rounded-lg border border-border bg-background px-3 font-normal"
                  value={request.sellerIco ?? ''}
                  disabled={readOnly || busy !== null}
                  onChange={(e) => void check({ ...request, sellerIco: e.target.value || undefined })}
                >
                  <option value="">{t('step3.sellers.all')}</option>
                  {preview.sellers.map((s) => (
                    <option key={s.ico} value={s.ico}>
                      {t('step3.sellers.row', { name: s.name ?? '–', ico: s.ico, count: s.invoices })}
                    </option>
                  ))}
                </select>
              </label>
            </Banner>
          )}
          {preview.numbering && preview.numbering.length > 0 && (
            <div className="rounded-lg border border-border p-4 text-sm">
              <p className="flex items-center gap-1.5 font-semibold">
                <Hash className="h-4 w-4 text-primary" />
                {t('numbering.title')}
              </p>
              <ul className="mt-2 space-y-1 text-muted-foreground">
                {preview.numbering.map((n) => (
                  <li key={n.documentType}>
                    {t('numbering.row', { type: t(`numbering.types.${n.documentType}`), pattern: n.pattern, next: n.nextNumber, current: n.current })}
                    {n.existingDocuments > 0 && <> {t('numbering.existing', { count: n.existingDocuments })}</>}
                  </li>
                ))}
              </ul>
              <label className="mt-3 flex items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 accent-primary"
                  checked={adoptNumbering}
                  disabled={readOnly || busy !== null}
                  onChange={(e) => setAdoptNumbering(e.target.checked)}
                />
                <span>{t('numbering.adopt')}</span>
              </label>
            </div>
          )}
          <Skipped rows={preview.skipped} />
          {(preview.invoices > 0 || hasExtra(preview)) && (
            <button type="button" className={primary} disabled={readOnly || busy !== null} onClick={confirm}>
              {busy === 'import' ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
              {preview.invoices > 0 ? t('step3.confirm', { count: preview.invoices }) : t('step3.confirmExtra')}
            </button>
          )}
        </div>
      )}

      {result && (
        <div className="mt-4 space-y-3">
          <Banner tone="ok" title={t('step3.done', { count: result.invoices, contacts: result.contactsCreated })}>
            {result.originalPdfs && (
              <p className="text-sm">
                {t(source === 'fakturoid' ? 'step3.fakturoid.pdfs' : 'step3.pdfs', { archived: result.originalPdfs.archived })}
                {result.originalPdfs.missing > 0 && ` ${t('step3.pdfsMissing', { missing: result.originalPdfs.missing })}`}
              </p>
            )}
            {result.businessFilled && result.businessFilled.length > 0 && (
              <p className="text-sm">
                {t('step3.businessDone', { fields: businessFields(result.businessFilled) })}{' '}
                <Link href="/settings/company" className="font-semibold text-primary hover:underline">
                  {t('step3.businessCheck')}
                </Link>
              </p>
            )}
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
              <Link href="/invoices" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">
                <FileText className="h-4 w-4" />
                {t('step3.open')}
              </Link>
              <Link href="/contacts" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">
                <Users className="h-4 w-4" />
                {t('step3.openContacts')}
              </Link>
            </div>
          </Banner>
          {result.numberingAdopted && result.numberingAdopted.length > 0 && (
            <p className="flex items-center gap-1.5 text-sm">
              <Hash className="h-4 w-4 text-primary" />
              {t('numbering.adopted')}{' '}
              <Link href="/settings/numbering" className="font-semibold text-primary hover:underline">
                {t('numbering.check')}
              </Link>
            </p>
          )}
          {result.sellerUpdate && !readOnly && <SellerUpdateOffer update={result.sellerUpdate} date={date} idTerms={idTerms} />}
          <Skipped rows={result.skipped} />
        </div>
      )}
    </section>
  );
}

/** The newest imported invoice shows other supplier details: offer them for the profile, applied only on click. */
function SellerUpdateOffer({ update, date, idTerms }: { update: SellerUpdate; date: (iso: string) => string; idTerms: IdTerms }) {
  const t = useTranslations('settings.import.step3.sellerUpdate');
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const apply = async () => {
    setState('busy');
    const res = await updateCompany(update.patch);
    if (res.ok) {
      setState('done');
      toast({ text: t('applied'), tone: 'ok' });
    } else {
      setState('idle');
      toast({ text: t('failed'), tone: 'err' });
    }
  };
  return (
    <div className="rounded-lg border border-border p-4 text-sm">
      <p className="font-semibold">{t('title', { number: update.invoiceNumber, date: date(update.issueDate) })}</p>
      <dl className="mt-2 space-y-1">
        {update.changes.map((c) => (
          <div key={c.field} className="grid gap-x-3 sm:grid-cols-[8rem_1fr]">
            <dt className="text-muted-foreground">{idTerms && c.field === 'dic' ? idTerms.dic : t(`fields.${c.field}`)}</dt>
            <dd className="break-words">
              <span className="text-muted-foreground line-through">{c.from ?? t('empty')}</span> <ArrowRight className="inline h-3.5 w-3.5" /> {c.to}
            </dd>
          </div>
        ))}
      </dl>
      {state === 'done' ? (
        <p className="mt-3 inline-flex items-center gap-1.5 font-semibold text-success">
          <CheckCircle2 className="h-4 w-4" />
          {t('applied')}
        </p>
      ) : (
        <button type="button" className={cn(button, 'mt-3')} disabled={state === 'busy'} onClick={apply}>
          {state === 'busy' && <Loader2 className="h-4 w-4 animate-spin" />}
          {t('apply')}
        </button>
      )}
    </div>
  );
}

/**
 * How each column of the file is read, with a few values from it. Opens by
 * itself when a required column was not recognised; otherwise it is there to
 * fix a wrong guess. "Apply" previews again with the user's mapping.
 */
function ColumnMapping({
  columns,
  missing,
  disabled,
  idTerms,
  onApply
}: {
  columns: ImportColumn[];
  missing: ('number' | 'customer' | 'amount')[];
  disabled: boolean;
  idTerms: IdTerms;
  onApply: (mapping: (ImportField | null)[]) => void;
}) {
  const t = useTranslations('settings.import.mapping');
  const [fields, setFields] = useState<(ImportField | null)[]>(() => columns.map((c) => c.field));
  const changed = fields.some((f, i) => f !== columns[i]?.field);
  const required = missing.length > 0;
  return (
    <details open={required} className={cn('rounded-lg border p-3 text-sm', required ? 'border-warning/60' : 'border-border')}>
      <summary className="cursor-pointer font-semibold">{required ? t('requiredTitle') : t('title')}</summary>
      {required && <p className="mt-2 text-muted-foreground">{t('requiredLead', { fields: missing.map((m) => t(`required.${m}`)).join(', ') })}</p>}
      <div className="mt-3 max-h-[28rem] space-y-2 overflow-y-auto">
        {columns.map((col, i) => (
          <div key={i} className="grid gap-1 rounded-md bg-secondary/40 p-2 sm:grid-cols-[1fr_14rem] sm:items-center sm:gap-3">
            <div className="min-w-0">
              <p className="truncate font-semibold">{col.header || t('noHeader', { n: i + 1 })}</p>
              <p className="truncate text-xs text-muted-foreground">{col.samples.length > 0 ? col.samples.join(' · ') : t('empty')}</p>
            </div>
            <select
              aria-label={t('selectLabel', { column: col.header || String(i + 1) })}
              className="h-9 w-full rounded-lg border border-border bg-background px-2"
              value={fields[i] ?? ''}
              disabled={disabled}
              onChange={(e) => {
                const next = [...fields];
                next[i] = (e.target.value || null) as ImportField | null;
                setFields(next);
              }}
            >
              <option value="">{t('ignore')}</option>
              {IMPORT_FIELDS.map((f) => (
                <option key={f} value={f}>
                  {idTerms && (f === 'ico' || f === 'dic') ? idTerms[f] : t(`fields.${f}`)}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
      <button type="button" className={cn(button, 'mt-3')} disabled={disabled || (!changed && !required)} onClick={() => onApply(fields)}>
        <ArrowRight className="h-4 w-4" />
        {t('apply')}
      </button>
    </details>
  );
}

function Skipped({ rows }: { rows: InvoiceSkip[] }) {
  const t = useTranslations('settings.import');
  if (rows.length === 0) return null;
  return (
    <details className="rounded-lg border border-border p-3 text-sm">
      <summary className="cursor-pointer font-semibold">{t('skipped.title', { count: rows.length })}</summary>
      <ul className="mt-2 max-h-56 space-y-0.5 overflow-y-auto text-xs text-muted-foreground">
        {rows.slice(0, 200).map((row) => (
          <li key={`${row.line}-${row.reason}`}>
            {t('skipped.row', { line: row.line, number: row.number || '–' })} {t(`skipped.reasons.${row.reason}`)}
          </li>
        ))}
      </ul>
    </details>
  );
}

function errorText(t: ReturnType<typeof useTranslations>, error: unknown): string {
  const known = [
    'unknown_columns',
    'xls_unsupported',
    'xlsx_unreadable',
    'invalid_mapping',
    'pattern_clash',
    'too_many_rows',
    'no_file',
    'forbidden',
    'bitfaktura_account',
    'bitfaktura_unauthorized',
    'bitfaktura_unreachable',
    'fakturoid_account',
    'fakturoid_unauthorized',
    'fakturoid_blocked',
    'fakturoid_unreachable'
  ];
  return t(`errors.${typeof error === 'string' && known.includes(error) ? error : 'failed'}`);
}
