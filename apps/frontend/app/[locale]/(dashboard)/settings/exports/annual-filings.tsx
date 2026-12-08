'use client';

import { FeatureBadge } from '@/components/plan-lock';
import { planRequiredIn, type FeatureUsage } from '@/lib/usage';
import { useEffect, useState } from 'react';
import { Download, FileText, Printer } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { InfoHint } from '@/components/info-hint';
import { inputClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';
import { FILING_PERSON_PATTERNS, FormNotPublishedError, generateCsszOsvc, generateDpfdp, type AnnualFilingsInputs, type VaultKey } from '@faktur/cz-compliance';
import { useVault } from '@/components/vault/vault-provider';
import { isAmountsSealedRefusal, saveText, sealedFilingLines } from '@/lib/vault/sealed-exports';
import { schemaProblems } from '@/lib/schema-problems';

interface Filings {
  year: number;
  basis: 'cash' | 'accrual';
  vatPayer: boolean;
  counts: { invoices: number; expenses: number; missingRates: number };
  dpfo: { flatRate: number | null; rows: Record<string, number> };
  cssz: { insured: boolean; nextMinimumKnown: boolean; rows: Record<string, number> };
  health: {
    profit: number;
    baseFromProfit: number;
    minBase: number;
    base: number;
    premium: number;
    paid: number;
    balance: number;
    nextAdvance: number;
    nextMinimumKnown: boolean;
  };
  forms: { dpfdp: string | null; cssz: boolean };
  insurers: { code: string; name: string }[];
}

/** With sealed amounts: the vault is locked, some documents stay shut, or they were all opened here. */
type Sealed = { kind: 'locked' } | { kind: 'unreadable'; count: number } | { kind: 'opened'; count: number };

/** The browser's lines in the shape the server's `GET /exports/annual-filings` gives. */
async function openFilings(key: VaultKey, inputs: AnnualFilingsInputs) {
  const out = await sealedFilingLines(key, inputs);
  if (!out.lines) return { data: null, lines: null, missing: out.missing };
  const data: Filings = {
    year: inputs.figures.year,
    basis: inputs.figures.basis,
    vatPayer: inputs.vatPayer,
    counts: out.counts,
    ...out.lines,
    forms: inputs.forms,
    insurers: [...inputs.insurers]
  };
  return { data, lines: out.lines, missing: 0 };
}

/** The person data as the server's POST routes take it; null when a value has the wrong format. */
function filingPerson(person: Record<string, string>) {
  const out: { birthNumber?: string; taxOffice?: number; taxWorkplace?: number; dataBox?: string; variableSymbol?: string; ossz?: string } = {};
  for (const [k, raw] of Object.entries(person)) {
    const v = raw.trim();
    if (!v) continue;
    if (k === 'taxOffice' || k === 'taxWorkplace') {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1 || n > 9999) return null;
      out[k] = n;
      continue;
    }
    const pattern = FILING_PERSON_PATTERNS[k as keyof typeof FILING_PERSON_PATTERNS];
    if (pattern && !pattern.test(v)) return null;
    (out as Record<string, string>)[k] = v;
  }
  return out;
}

const EXPENSE_MODES = ['60', '80', '40', '30', 'actual'] as const;
const DPFO_ROWS = ['r101', 'r102', 'r113', 'r61', 'r56', 'r57', 'r64', 'r65a', 'r71', 'r84', 'r91'] as const;
const DPFO_STRONG = new Set(['r113', 'r71', 'r91']);
const CSSZ_ROWS = ['r24', 'r25', 'r27', 'r28', 'r32', 'r33', 'r34', 'r35', 'r36'] as const;
const CSSZ_STRONG = new Set(['r32', 'r34', 'r36']);
const HEALTH_ROWS = ['profit', 'baseFromProfit', 'minBase', 'base', 'premium', 'paid', 'balance', 'nextAdvance'] as const;
const HEALTH_STRONG = new Set(['premium', 'balance', 'nextAdvance']);
const ERROR_CODES = ['form_not_published', 'year_not_supported', 'invalid_filings_query', 'form_blocked'] as const;

/** Office codes from Settings → Company or looked up from the company address on the server, and the data box from Settings. */
export interface AnnualFilingsPrefill {
  taxOffice: number | null;
  taxWorkplace: number | null;
  ossz: string | null;
  dataBox: string | null;
  /** Zdravotní pojišťovna code from Settings → Company. */
  insurer?: string | null;
}

const REMEMBER_KEY = 'billanta.filings.person';
type Remembered = { birthNumber?: string; variableSymbol?: string };

function readRemembered(): Remembered | null {
  try {
    const raw = window.localStorage.getItem(REMEMBER_KEY);
    const v = raw ? (JSON.parse(raw) as unknown) : null;
    if (!v || typeof v !== 'object') return null;
    const o = v as Record<string, unknown>;
    return {
      birthNumber: typeof o.birthNumber === 'string' ? o.birthNumber : undefined,
      variableSymbol: typeof o.variableSymbol === 'string' ? o.variableSymbol : undefined
    };
  } catch {
    return null;
  }
}

function writeRemembered(v: Remembered | null) {
  try {
    if (v) window.localStorage.setItem(REMEMBER_KEY, JSON.stringify(v));
    else window.localStorage.removeItem(REMEMBER_KEY);
  } catch {
    // Storage blocked: the fields still work, they are just not kept.
  }
}

/**
 * Roční podání for an OSVČ: the DPFO return (EPO XML), the přehled for ČSSZ
 * (ePortál XML) and the values for the health insurer's own form, all from
 * the year's documents. Personal data for the files is typed here, sent in
 * the POST body and never stored on the server. Filing itself is always the
 * user's step.
 */
export function AnnualFilings({ prefill, usage }: { prefill: AnnualFilingsPrefill; usage?: FeatureUsage | null }) {
  const tPlan = useTranslations('planLimits');
  const t = useTranslations('settings.exports.filings');
  const tLock = useTranslations('recordLock');
  const locale = useLocale();
  const now = new Date();
  // Always the year being filed: the current year's forms only come out the
  // next January, so defaulting to it in autumn showed two dead buttons.
  const [year, setYear] = useState(String(now.getFullYear() - 1));
  const [mode, setMode] = useState<(typeof EXPENSE_MODES)[number]>('60');
  const [basis, setBasis] = useState<'cash' | 'accrual'>('cash');
  const [activity, setActivity] = useState<'H' | 'V'>('H');
  const [fromMonth, setFromMonth] = useState('1');
  const [taxAdvances, setTaxAdvances] = useState('');
  const [spouse, setSpouse] = useState(false);
  const [person, setPerson] = useState({
    birthNumber: '',
    taxOffice: prefill.taxOffice == null ? '' : String(prefill.taxOffice),
    taxWorkplace: prefill.taxWorkplace == null ? '' : String(prefill.taxWorkplace),
    ossz: prefill.ossz ?? '',
    variableSymbol: '',
    dataBox: prefill.dataBox ?? ''
  });
  const prefilled = prefill.taxOffice != null || prefill.ossz != null || !!prefill.dataBox;
  const [remember, setRemember] = useState(false);
  // 409 filing_needs_full_view: the member does not see the whole company.
  const [partial, setPartial] = useState(false);

  // Rodné číslo and VS ČSSZ are personal data the server never keeps; the
  // user may opt in to keep them in this browser only. Storage can throw
  // (private mode, blocked site data), which just means nothing is kept.
  useEffect(() => {
    const saved = readRemembered();
    if (!saved) return;
    setRemember(true);
    setPerson((p) => ({ ...p, birthNumber: saved.birthNumber ?? p.birthNumber, variableSymbol: saved.variableSymbol ?? p.variableSymbol }));
  }, []);
  useEffect(() => {
    if (remember) writeRemembered({ birthNumber: person.birthNumber, variableSymbol: person.variableSymbol });
  }, [remember, person.birthNumber, person.variableSymbol]);
  const toggleRemember = (on: boolean) => {
    setRemember(on);
    if (!on) writeRemembered(null);
  };
  const [insurer, setInsurer] = useState(prefill.insurer || '111');
  const [data, setData] = useState<Filings | null | undefined>(undefined);
  const [busy, setBusy] = useState<'dpfdp' | 'osvc' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sealed, setSealed] = useState<Sealed | null>(null);
  const { key: vaultKey, requestUnlock } = useVault();
  const tSealed = useTranslations('vault.amounts');
  const years = Array.from({ length: 4 }, (_, i) => String(now.getFullYear() - i));

  const query: Record<string, string> = { year, expenses: mode, basis, activity };
  if (fromMonth !== '1') query.months = Array.from({ length: 13 - Number(fromMonth) }, (_, i) => Number(fromMonth) + i).join(',');
  if (taxAdvances) query.taxAdvancesPaid = taxAdvances;
  if (spouse) query.spouseCredit = 'true';
  const qs = new URLSearchParams(query).toString();

  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => {
      (async () => {
        const res = await fetch(`/api/files/exports/annual-filings?${qs}`);
        if (!(await isAmountsSealedRefusal(res))) {
          const json = res.ok ? ((await res.json()) as Filings) : null;
          if (alive) {
            setSealed(null);
            setPartial(res.status === 409);
            setData(json);
          }
          return;
        }
        // Sealed amounts (Důvěrný režim): this browser opens them and computes the same lines.
        if (!vaultKey) {
          if (alive) {
            setSealed({ kind: 'locked' });
            setData(undefined);
          }
          return;
        }
        const inputs = await fetch(`/api/files/exports/annual-filings-inputs?${qs}`);
        if (!inputs.ok) throw new Error(String(inputs.status));
        const body = (await inputs.json()) as AnnualFilingsInputs;
        const out = await openFilings(vaultKey, body);
        if (!alive) return;
        setSealed(out.data ? { kind: 'opened', count: body.sealedDocs.length } : { kind: 'unreadable', count: out.missing });
        setData(out.data ?? undefined);
      })().catch(() => alive && setData(null));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [qs, vaultKey]);

  /** The file is written here from the opened lines; the inputs route counts it on the plan. */
  async function downloadSealed(kind: 'dpfdp' | 'osvc') {
    if (!vaultKey) return;
    const filer = filingPerson(person);
    if (!filer) {
      setError(t('errors.invalid_filings_query'));
      return;
    }
    const res = await fetch(`/api/files/exports/annual-filings-inputs?${qs}&file=${kind}`);
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      const plan = res.status === 403 ? planRequiredIn(text) : null;
      if (plan) {
        setError(tPlan('planRequired', { plan: tPlan(`plans.${plan}`) }));
        return;
      }
      const code = ERROR_CODES.find((c) => text.includes(c));
      setError(text.includes('filing_needs_full_view') ? tLock('filingNeedsFullView') : code ? t(`errors.${code}`) : t('errors.generic'));
      return;
    }
    const inputs = (await res.json()) as AnnualFilingsInputs;
    const { lines, missing } = await openFilings(vaultKey, inputs);
    if (!lines) {
      setError(tSealed('exportUnreadable', { count: missing }));
      return;
    }
    const filerData = { submitter: inputs.submitter, ...filer };
    try {
      if (kind === 'dpfdp') saveText(`dpfdp-${lines.dpfo.year}.xml`, generateDpfdp(lines.dpfo, filerData), 'application/xml;charset=utf-8');
      else saveText(`prehled-osvc-cssz-${lines.cssz.year}.xml`, generateCsszOsvc(lines.cssz, filerData), 'application/xml;charset=utf-8');
    } catch (err) {
      setError(err instanceof FormNotPublishedError ? t('errors.form_not_published') : t('errors.generic'));
    }
  }

  async function download(kind: 'dpfdp' | 'osvc') {
    setBusy(kind);
    setError(null);
    try {
      if (sealed) {
        await downloadSealed(kind);
        return;
      }
      const body: Record<string, unknown> = { ...query };
      for (const [k, v] of Object.entries(person)) if (v.trim()) body[k] = v.trim();
      const res = await fetch(`/api/files/exports/annual-filings/${kind}.xml`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        const plan = res.status === 403 ? planRequiredIn(text) : null;
        if (plan) {
          setError(tPlan('planRequired', { plan: tPlan(`plans.${plan}`) }));
          return;
        }
        const code = ERROR_CODES.find((c) => text.includes(c));
        setError(text.includes('filing_needs_full_view') ? tLock('filingNeedsFullView') : code ? t(`errors.${code}`) : t('errors.generic'));
        return;
      }
      const blob = await res.blob();
      const name = /filename="?([^";]+)"?/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? `${kind}-${year}.xml`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      URL.revokeObjectURL(url);
      const problems = schemaProblems(res.headers.get('x-schema-problems'));
      if (problems.length > 0) setError(t('schemaProblems', { problems: problems.join(', ') }));
    } catch {
      setError(t('errors.generic'));
    } finally {
      setBusy(null);
    }
  }

  const czk = new Intl.NumberFormat(locale, { style: 'currency', currency: 'CZK', maximumFractionDigits: 0 });
  const line = (key: string, label: string, value: number, strong: boolean, prefix?: string) => (
    <div key={key} className={cn('flex items-baseline justify-between gap-3 py-1.5', strong && 'font-bold')}>
      <span className="text-muted-foreground">
        {prefix && <span className="mr-1 tabular-nums">{prefix}</span>}
        {label}
      </span>
      <span className="tabular-nums">{czk.format(value)}</span>
    </div>
  );
  const personField = (key: keyof typeof person, opts?: { hint?: string; inputMode?: 'numeric' }) => (
    <label className="space-y-1">
      <span className="font-semibold">{opts?.hint ? <InfoHint hint={opts.hint}>{t(`person.${key}`)}</InfoHint> : t(`person.${key}`)}</span>
      <input
        className={inputClass}
        inputMode={opts?.inputMode}
        autoComplete="off"
        value={person[key]}
        onChange={(e) => setPerson((p) => ({ ...p, [key]: e.target.value }))}
      />
    </label>
  );
  const button = 'inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-semibold hover:border-primary hover:text-primary disabled:cursor-not-allowed disabled:opacity-50';
  const insurerName = data?.insurers.find((i) => i.code === insurer)?.name;

  return (
    <section className="rounded-xl border border-border bg-card p-4 sm:p-5 print:border-0 print:p-0">
      <div className="flex items-start gap-3">
        <FileText className="mt-0.5 h-6 w-6 shrink-0 text-primary print:hidden" />
        <div>
          <h2 className="flex flex-wrap items-center gap-2 font-bold">
            {t('title', { year })}
            {/* The tax and insurance calculation is the riskiest thing the app prefills, so it is labelled beta until reviewed. */}
            <span className="rounded-full bg-amber-500/15 px-2 py-px text-[11px] font-semibold text-amber-700 dark:text-amber-300">{t('beta')}</span>
          </h2>
          <p className="mt-1 text-sm text-muted-foreground print:hidden">{t('hint')}</p>
          <FeatureBadge usage={usage} className="mt-2 print:hidden" />
        </div>
      </div>

      <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2 print:hidden">
        <label className="space-y-1">
          <span className="font-semibold">{t('year')}</span>
          <select className={inputClass} value={year} onChange={(e) => setYear(e.target.value)}>
            {years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="font-semibold">{t('expenses')}</span>
          <select className={inputClass} value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
            {EXPENSE_MODES.map((m) => (
              <option key={m} value={m}>
                {t(`modes.${m}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="font-semibold">
            <InfoHint hint={t('basisHint')}>{t('basis')}</InfoHint>
          </span>
          <select className={inputClass} value={basis} onChange={(e) => setBasis(e.target.value as typeof basis)}>
            <option value="cash">{t('basisCash')}</option>
            <option value="accrual">{t('basisAccrual')}</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="font-semibold">
            <InfoHint hint={t('activityHint')}>{t('activity')}</InfoHint>
          </span>
          <select className={inputClass} value={activity} onChange={(e) => setActivity(e.target.value as typeof activity)}>
            <option value="H">{t('activityMain')}</option>
            <option value="V">{t('activitySecondary')}</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="font-semibold">{t('fromMonth')}</span>
          <select className={inputClass} value={fromMonth} onChange={(e) => setFromMonth(e.target.value)}>
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i} value={String(i + 1)}>
                {new Intl.DateTimeFormat(locale, { month: 'long' }).format(new Date(Date.UTC(2024, i, 15)))}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="font-semibold">
            <InfoHint hint={t('taxAdvancesHint')}>{t('taxAdvances')}</InfoHint>
          </span>
          <input className={inputClass} inputMode="numeric" value={taxAdvances} onChange={(e) => setTaxAdvances(e.target.value.replace(/[^\d]/g, ''))} placeholder="0" />
        </label>
        <label className="flex items-center gap-2 sm:col-span-2">
          <input type="checkbox" checked={spouse} onChange={(e) => setSpouse(e.target.checked)} />
          <InfoHint hint={t('spouseHint')}>{t('spouse')}</InfoHint>
        </label>
      </div>

      {data === null && <p className="mt-4 text-sm text-destructive">{partial ? tLock('filingNeedsFullView') : t('failed')}</p>}
      {sealed?.kind === 'locked' && (
        <p className="mt-4 text-sm text-warning print:hidden">
          {tSealed('reportLocked')}{' '}
          <button type="button" onClick={() => void requestUnlock()} className="font-semibold text-primary hover:underline">
            {tSealed('unlock')}
          </button>
        </p>
      )}
      {sealed?.kind === 'unreadable' && <p className="mt-4 text-sm text-destructive">{tSealed('reportUnreadable', { count: sealed.count })}</p>}
      {sealed?.kind === 'opened' && data && <p className="mt-4 text-xs text-muted-foreground print:hidden">{tSealed('reportIncluded', { count: sealed.count })}</p>}
      {data && (
        <>
          <div className="mt-5 grid gap-4 text-sm md:grid-cols-2">
            <div>
              <h3 className="mb-1 font-semibold">{t('dpfoTitle')}</h3>
              <div className="divide-y divide-border rounded-lg border border-border px-3">
                {DPFO_ROWS.filter((r) => r !== 'r61' || (data.dpfo.rows.r61 ?? 0) > 0)
                  .filter((r) => r !== 'r65a' || spouse)
                  .map((r) =>
                    line(r, t(`dpfo.${r}`, { rate: data.dpfo.flatRate ?? 0 }), r === 'r64' || r === 'r65a' ? -data.dpfo.rows[r]! : data.dpfo.rows[r]!, DPFO_STRONG.has(r), t('rowNo', { n: r.slice(1) }))
                  )}
              </div>
            </div>
            <div>
              <h3 className="mb-1 font-semibold">{t('csszTitle')}</h3>
              {data.cssz.insured ? (
                <div className="divide-y divide-border rounded-lg border border-border px-3">
                  {CSSZ_ROWS.map((r) => line(r, t(`cssz.${r}`), data.cssz.rows[r]!, CSSZ_STRONG.has(r), t('rowNo', { n: r.slice(1) })))}
                </div>
              ) : (
                <p className="rounded-lg border border-border p-3 text-muted-foreground">{t('csszNotInsured')}</p>
              )}
              {!data.cssz.nextMinimumKnown && <p className="mt-2 text-xs text-warning">{t('nextUnknown')}</p>}
            </div>
            <div className="md:col-span-2">
              <h3 className="mb-1 font-semibold">{t('healthTitle')}</h3>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="divide-y divide-border rounded-lg border border-border px-3">
                  {HEALTH_ROWS.map((r) => line(r, t(`health.${r}`), data.health[r], HEALTH_STRONG.has(r)))}
                </div>
                <div className="space-y-2 text-muted-foreground">
                  <label className="block space-y-1 print:hidden">
                    <span className="font-semibold text-foreground">{t('insurer')}</span>
                    <select className={inputClass} value={insurer} onChange={(e) => setInsurer(e.target.value)}>
                      {data.insurers.map((i) => (
                        <option key={i.code} value={i.code}>
                          {i.code} {i.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="hidden font-semibold text-foreground print:block">
                    {insurer} {insurerName}
                  </p>
                  <p>{t('healthHowTo')}</p>
                </div>
              </div>
            </div>
          </div>
          {data.counts.missingRates > 0 && <p className="mt-2 text-xs text-warning">{t('missingRates', { count: data.counts.missingRates })}</p>}

          <details className="mt-5 rounded-lg border border-border p-3 text-sm print:hidden">
            <summary className="cursor-pointer font-semibold">{t('personTitle')}</summary>
            <p className="mt-2 text-xs text-muted-foreground">{t('personHint')}</p>
            {prefilled && <p className="mt-1 text-xs text-muted-foreground">{t('person.prefilled')}</p>}
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {personField('birthNumber', { hint: t('person.birthNumberHint') })}
              {personField('taxOffice', { hint: t('person.taxOfficeHint'), inputMode: 'numeric' })}
              {personField('taxWorkplace', { inputMode: 'numeric' })}
              {personField('ossz', { hint: t('person.osszHint'), inputMode: 'numeric' })}
              {personField('variableSymbol', { hint: t('person.variableSymbolHint'), inputMode: 'numeric' })}
              {personField('dataBox')}
              <label className="flex items-center gap-2 sm:col-span-2">
                <input type="checkbox" checked={remember} onChange={(e) => toggleRemember(e.target.checked)} />
                <InfoHint hint={t('person.rememberHint')}>{t('person.remember')}</InfoHint>
              </label>
            </div>
          </details>

          <div className="mt-4 flex flex-wrap items-center gap-3 print:hidden">
            <button type="button" className={button} disabled={!data.forms.dpfdp || busy != null} onClick={() => download('dpfdp')}>
              <Download className="h-4 w-4" />
              {data.forms.dpfdp ? t('downloadDpfdp', { form: data.forms.dpfdp }) : t('dpfdpMissing', { year: data.year, next: data.year + 1 })}
            </button>
            <button type="button" className={button} disabled={!data.forms.cssz || !data.cssz.insured || busy != null} onClick={() => download('osvc')}>
              <Download className="h-4 w-4" />
              {data.forms.cssz ? t('downloadCssz') : t('csszMissing', { year: data.year, next: data.year + 1 })}
            </button>
            <button type="button" className={button} onClick={() => window.print()}>
              <Printer className="h-4 w-4" />
              {t('print')}
            </button>
          </div>
          {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
          <ul className="mt-3 space-y-1 text-xs text-muted-foreground print:hidden">
            <li>
              <a href="https://adisspr.mfcr.cz/pmd/epo/formulare" target="_blank" rel="noreferrer" className="font-semibold text-primary hover:underline">
                {t('epoLink')}
              </a>
              {' – '}
              {t('epoHow')}
            </li>
            <li>
              <a href="https://eportal.cssz.cz/" target="_blank" rel="noreferrer" className="font-semibold text-primary hover:underline">
                {t('csszLink')}
              </a>
              {' – '}
              {t('csszHow')}
            </li>
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">{t('disclaimer')}</p>
        </>
      )}
    </section>
  );
}
