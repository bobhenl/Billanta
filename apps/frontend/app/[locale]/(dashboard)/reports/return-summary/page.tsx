import type { Metadata } from 'next';
import { Download, ExternalLink } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { countryFeatures } from '@faktur/cz-compliance';
import { Banner } from '@/components/banner';
import { settingsGate } from '@/components/settings-gate';
import { Link, redirect } from '@/i18n/navigation';
import { apiFetch, ApiError, NoTenantError, NotSignedInError } from '@/lib/api-client';
import { fetchTenant, taxCountryOf } from '@/lib/tenant';
import { buttonClass, inputClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('returnSummary');
  return { title: t('metaTitle') };
}

interface Source {
  title: string;
  url: string;
}
interface PackReturn {
  form: { form: string; title: string; portal: Source; source: Source; checked: string; notes: string[] };
  label: string;
  currency: string;
  totals: { sales: { exemptNet: number }; reverseChargePurchases: number };
  boxes: { code: string; label: string; amount: number | null }[];
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The last full calendar quarter: the period most people open this page for. */
function lastQuarter(now: Date): { from: string; to: string } {
  const q = Math.floor(now.getMonth() / 3);
  const start = new Date(now.getFullYear(), (q - 1) * 3, 1);
  const end = new Date(now.getFullYear(), q * 3, 0);
  return { from: iso(start), to: iso(end) };
}

/**
 * Return summary for a country-pack company (GB VAT100, AU BAS, NZ GST101A,
 * CA GST34, IE VAT3, SG GST F5, US sales tax by rate): the period's
 * documents mapped to the form's boxes, read-only, with the portal to file
 * at. Billanta files nothing; the user copies the figures.
 */
export default async function ReturnSummaryPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const gate = await settingsGate('exports');
  if (gate) return gate;
  const t = await getTranslations('returnSummary');
  const locale = await getLocale();
  const sp = await searchParams;
  const fallback = lastQuarter(new Date());
  const from = sp.from && DAY.test(sp.from) ? sp.from : fallback.from;
  const to = sp.to && DAY.test(sp.to) && sp.to >= from ? sp.to : from === fallback.from ? fallback.to : from;
  const query = `from=${from}&to=${to}`;

  let r: PackReturn;
  try {
    const tenant = await fetchTenant();
    if (!tenant) throw new NoTenantError('');
    if (!countryFeatures(taxCountryOf(tenant)).packReturnSummary) {
      return (
        <Banner tone="info" className="mt-6">
          {t('notSupported')}
        </Banner>
      );
    }
    r = await apiFetch<PackReturn>(`/api/v1/exports/pack-return?${query}`);
  } catch (error) {
    if (error instanceof NotSignedInError) redirect({ href: '/login', locale });
    if (error instanceof ApiError && error.status === 409 && error.body.includes('filing_needs_full_view')) {
      return (
        <Banner tone="info" className="mt-6">
          {(await getTranslations('recordLock'))('filingNeedsFullView')}
        </Banner>
      );
    }
    const unsupported = error instanceof ApiError && error.body.includes('country_not_supported');
    return (
      <Banner tone={error instanceof NoTenantError || unsupported ? 'info' : 'err'} className="mt-6">
        {t(
          error instanceof NoTenantError
            ? 'noTenant'
            : unsupported
              ? 'notSupported'
              : error instanceof ApiError && error.status === 503
                ? 'ratesUnavailable'
                : 'loadError'
        )}
      </Banner>
    );
  }

  const money = new Intl.NumberFormat(locale, { style: 'currency', currency: r.currency });
  const external = 'inline-flex items-center gap-1 font-semibold text-primary hover:underline';
  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/reports" className="text-sm font-semibold text-primary hover:underline">
        {t('back')}
      </Link>
      <h1 className="mt-2 text-2xl font-extrabold tracking-tight">{t('title', { form: r.form.form })}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{r.form.title}</p>

      <form method="get" className="mt-4 flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-sm">
          <span className="font-semibold">{t('from')}</span>
          <input type="date" name="from" defaultValue={from} required className={cn(inputClass, 'h-10')} />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-semibold">{t('to')}</span>
          <input type="date" name="to" defaultValue={to} required className={cn(inputClass, 'h-10')} />
        </label>
        <button type="submit" className={cn(buttonClass.secondary, 'h-10')}>
          {t('show')}
        </button>
        <a href={`/api/files/exports/pack-return.csv?${query}`} className={cn(buttonClass.secondary, 'h-10')}>
          <Download className="h-4 w-4" aria-hidden="true" />
          {t('downloadCsv')}
        </a>
      </form>

      <div className="mt-4 overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
              <th className="px-3 py-2">{t('box')}</th>
              <th className="px-3 py-2">{t('label')}</th>
              <th className="px-3 py-2 text-right">{t('amount')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {r.boxes.map((b) => (
              <tr key={b.code}>
                <td className="whitespace-nowrap px-3 py-2 font-semibold tabular-nums">{b.code}</td>
                <td className="px-3 py-2">{b.label}</td>
                <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                  {b.amount == null ? <span className="text-muted-foreground">{t('byHand')}</span> : money.format(b.amount)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        {r.totals.reverseChargePurchases > 0 && <li>{t('reverseChargeNote', { count: r.totals.reverseChargePurchases })}</li>}
        <li>{t('exemptNote')}</li>
        {r.form.notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>

      <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <a href={r.form.portal.url} target="_blank" rel="noreferrer" className={external}>
          {t('portal', { title: r.form.portal.title })}
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
        <a href={r.form.source.url} target="_blank" rel="noreferrer" className={external}>
          {t('source')}
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </p>
      <p className="mt-4 text-xs text-muted-foreground">{t('disclaimer', { checked: r.form.checked })}</p>
    </div>
  );
}
