'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { countryInvoiceSample, countryPack, defaultCountryFor, formatIban, hasSampleNames, type CountryInvoiceSample, type InvoiceRequirement } from '@faktur/cz-compliance';
import { Link } from '@/i18n/navigation';
import { intlLocale } from '@/i18n/locales';
import { useOpenCountries } from '@/lib/use-open-countries';
import { useMarketingCountry } from '@/components/marketing-country';
import { buttonClass } from '@/lib/ui-classes';
import { packTaxIdLabel } from '@/lib/pack-labels';
import { cn } from '@/lib/utils';
import { taxValues, type TaxPhrases } from '@/lib/tax-names';

/** The tax's name in every case the countrySample texts use, in the page language (lib/tax-names.ts). */
function useTaxValues(sample: CountryInvoiceSample) {
  const t = useTranslations('countrySample');
  const phrases = useTranslations().raw('taxNames') as TaxPhrases;
  const locale = useLocale();
  // The language the sample itself is built in.
  return taxValues(sample.country, locale === 'cs' || locale === 'sk' ? locale : 'en', phrases, t('taxFallback'));
}

const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * A sample invoice for a pack country this deployment opened
 * (EXTRA_COUNTRIES). Everything country-specific – currency, tax name and
 * rates, the tax ID names, the required details, the date and number format –
 * comes from the pack through `countryInvoiceSample`; this component only
 * lays it out. The parties and IDs are invented (country-samples.ts).
 * Renders nothing while no pack country is open, so a CZ / SK deployment
 * shows the page exactly as before.
 */
export function CountrySampleInvoice() {
  const t = useTranslations('countrySample');
  const locale = useLocale();
  const { open } = useOpenCountries();
  const [picked, setPicked] = useState<string | null>(null);
  const [today, setToday] = useState<string | null>(null);
  // The visitor's clock decides "today" (and so the rates in force), set after mount like the guest form.
  useEffect(() => setToday(isoDay(new Date())), []);

  // A pick here first, then the site's country (header pick or CDN guess), then the language's.
  const site = useMarketingCountry('CZ');
  const preferred = picked ?? site.chosen;
  const country = preferred && open.includes(preferred) ? preferred : open.length ? defaultCountryFor(locale, open) : null;
  // The pack's labels exist in cs / sk / en; other site languages read the English ones.
  const lang = locale === 'cs' || locale === 'sk' ? locale : 'en';
  const sample = useMemo(() => (country && today ? countryInvoiceSample(country, today, lang) : null), [country, today, lang]);
  if (!open.length || !country || !sample || !today) return null;

  const names = new Intl.DisplayNames([intlLocale(locale)], { type: 'region' });
  return (
    <section className="mt-12 max-w-4xl" aria-labelledby="country-sample">
      <h2 id="country-sample" className="text-xl font-bold tracking-tight">
        {t('title')}
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t('lead')}</p>
      <label className="mt-4 flex flex-wrap items-center gap-2 text-sm font-medium">
        {t('country')}
        <select className="min-h-10 rounded-md border border-input bg-background px-3 py-2 text-sm" value={country} onChange={(e) => {
            setPicked(e.target.value);
            site.pick(e.target.value);
          }}>
          {open.map((c) => (
            <option key={c} value={c}>
              {names.of(c) ?? c}
            </option>
          ))}
        </select>
      </label>
      <CountryInvoiceDetails country={country} today={today} sample={sample} />
      {/* The same test as landingCountries() (lib/open-countries.ts), which decides whether the page exists. */}
      {hasSampleNames(country) && sample.requirements.length > 0 && (
        <p className="mt-2 text-sm">
          <Link href={`/invoicing-in/${country.toLowerCase()}`} className="font-medium text-primary hover:underline">
            {t('more', { country: names.of(country) ?? country })} →
          </Link>
        </p>
      )}
    </section>
  );
}

/**
 * The sample sheet, the required details and the link to the guest form for
 * one country. `today` comes from the caller (the browser's clock above, the
 * server's on /invoicing-in), so the server render and hydration agree.
 */
export function CountryInvoiceDetails({ country, today, sample: given }: { country: string; today: string; sample?: CountryInvoiceSample }) {
  const t = useTranslations('countrySample');
  const locale = useLocale();
  const lang = locale === 'cs' || locale === 'sk' ? locale : 'en';
  const sample = given ?? countryInvoiceSample(country, today, lang);
  const countryName = new Intl.DisplayNames([intlLocale(locale)], { type: 'region' }).of(country) ?? country;
  if (!sample) return null;
  return (
    <>
      <SampleSheet sample={sample} today={today} countryName={countryName} />
      <CountryRules sample={sample} countryName={countryName} />
      <Link href={`/create-invoice?country=${country}`} className={cn(buttonClass.primary, 'mt-6 px-5 py-2.5')}>
        {t('cta', { country: countryName })}
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
      <p className="mt-4 text-xs text-muted-foreground">{t('disclaimer', { date: countryPack(country)?.verifiedAt ?? '' })}</p>
    </>
  );
}

/**
 * The sheet itself. The template pages (country-templates.tsx) pass their own
 * title, notes printed under the totals, the customer's country when it is
 * abroad, and `noTax` for a document that leaves the tax out on purpose.
 */
export function SampleSheet({
  sample,
  today,
  countryName,
  title,
  notes = [],
  noTax = false,
  customerCountry,
  className = 'mt-5'
}: {
  sample: CountryInvoiceSample;
  today: string;
  countryName: string;
  title?: string | null;
  notes?: readonly string[];
  noTax?: boolean;
  customerCountry?: string;
  className?: string;
}) {
  const t = useTranslations('countrySample');
  // Dates and amounts in the country's own format, whatever the page language.
  const money = new Intl.NumberFormat(sample.formatLocale, { style: 'currency', currency: sample.currency, minimumFractionDigits: sample.minorUnits, maximumFractionDigits: sample.minorUnits });
  const day = (iso: string) => new Intl.DateTimeFormat(sample.formatLocale, { dateStyle: 'medium' }).format(new Date(`${iso}T12:00:00`));
  const due = isoDay(new Date(new Date(`${today}T12:00:00`).getTime() + 14 * 86_400_000));
  const scale = 10 ** sample.minorUnits;
  const round = (v: number) => Math.round(v * scale) / scale;
  const rows = sample.lines.map((l) => ({ ...l, base: round(l.quantity * l.unitPrice) }));
  const base = round(rows.reduce((s, r) => s + r.base, 0));
  const tax = round(rows.reduce((s, r) => s + (r.taxRate ? round((r.base * r.taxRate) / 100) : 0), 0));
  const taxes = useTaxValues(sample);
  // sample.taxIds follows pack.taxIds one to one; the label is ours, in the page language, with the local name.
  const specs = countryPack(sample.country)?.taxIds ?? [];
  const ids = sample.taxIds
    .map((x, i) => ({ ...x, label: specs[i] ? packTaxIdLabel(t, sample.country, specs[i], taxes) : x.label }))
    .filter((x) => x.kind !== 'other' || x.requiredOnInvoice);

  return (
    <div className={cn('overflow-hidden rounded-xl', className, 'border border-border bg-card p-4 text-sm shadow-sm sm:p-6')}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-lg font-bold">{title ?? sample.title ?? t('docTitle')}</p>
        <p className="text-muted-foreground">
          {t('number')}: <span className="tabular-nums text-foreground">{`${today.slice(0, 4)}-0042`}</span>
        </p>
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('supplier')}</p>
          <p className="mt-1 font-semibold">{sample.supplier.name}</p>
          <p>{sample.supplier.street}</p>
          <p>
            {sample.supplier.postalCode} {sample.supplier.city}, {countryName}
          </p>
          {ids.map((x) => (
            <p key={x.label} className="text-muted-foreground">
              {x.label}: <span className="tabular-nums text-foreground">{x.value}</span>
            </p>
          ))}
        </div>
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('customer')}</p>
          <p className="mt-1 font-semibold">{sample.customer.name}</p>
          <p>{sample.customer.street}</p>
          <p>
            {sample.customer.postalCode} {sample.customer.city}
            {customerCountry && `, ${customerCountry}`}
          </p>
          <p className="mt-3 text-muted-foreground">
            {t('issueDate')}: <span className="text-foreground">{day(today)}</span>
          </p>
          <p className="text-muted-foreground">
            {t('dueDate')}: <span className="text-foreground">{day(due)}</span>
          </p>
        </div>
      </div>
      <div className="mt-5 overflow-x-auto">
        <table className="w-full min-w-[32rem] text-left">
          <thead className="border-b border-border text-xs text-muted-foreground">
            <tr>
              <th className="py-2 pr-2 font-medium">{t('description')}</th>
              <th className="py-2 pr-2 text-right font-medium">{t('quantity')}</th>
              <th className="py-2 pr-2 text-right font-medium">{t('unitPrice')}</th>
              {sample.standardRate != null && <th className="py-2 pr-2 text-right font-medium">{taxes.Tax}</th>}
              <th className="py-2 text-right font-medium">{t('amount')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-b border-border/60">
                <td className="py-2 pr-2">{t(`lines.${r.key}`)}</td>
                <td className="py-2 pr-2 text-right tabular-nums">{new Intl.NumberFormat(sample.formatLocale).format(r.quantity)}</td>
                <td className="py-2 pr-2 text-right tabular-nums">{money.format(r.unitPrice)}</td>
                {sample.standardRate != null && <td className="py-2 pr-2 text-right tabular-nums">{r.taxRate} %</td>}
                <td className="py-2 text-right tabular-nums">{money.format(r.base)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className="ml-auto mt-3 max-w-xs space-y-1">
        {sample.standardRate != null && (
          <>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{t('subtotal', taxes)}</dt>
              <dd className="tabular-nums">{money.format(base)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{t('taxAmount', { ...taxes, rate: sample.standardRate })}</dt>
              <dd className="tabular-nums">{money.format(tax)}</dd>
            </div>
          </>
        )}
        <div className="flex justify-between gap-4 border-t border-border pt-1 font-bold">
          <dt>{t('total')}</dt>
          <dd className="tabular-nums">{money.format(base + tax)}</dd>
        </div>
      </dl>
      {notes.map((n) => (
        <p key={n} className="mt-3 text-xs text-muted-foreground">
          {n}
        </p>
      ))}
      {sample.standardRate == null && !noTax && <p className="mt-3 text-xs text-muted-foreground">{t('noRate', { country: countryName })}</p>}
      <p className="mt-4 text-muted-foreground">
        {t('payTo')}:{' '}
        <span className="tabular-nums text-foreground">{sample.supplierIban ? formatIban(sample.supplierIban) : sample.supplierAccount}</span>
      </p>
    </div>
  );
}

export function CountryRules({ sample, countryName, className = 'mt-6' }: { sample: CountryInvoiceSample; countryName: string; className?: string }) {
  const t = useTranslations('countrySample');
  const locale = useLocale();
  const taxes = useTaxValues(sample);
  const amount = (v: { amount: number; currency: string }) => new Intl.NumberFormat(intlLocale(locale), { style: 'currency', currency: v.currency, maximumFractionDigits: 0 }).format(v.amount);
  // One line per field: a requirement listed twice (always, and again for B2B) shows the unconditional one.
  const seen = new Set<string>();
  const reqs = sample.requirements.filter((r: InvoiceRequirement) => !seen.has(r.field) && seen.add(r.field));
  return (
    <div className={className}>
      <h3 className="font-semibold">{t('requiredTitle', { country: countryName })}</h3>
      <ul className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        {reqs.map((r) => (
          <li key={r.field} className="flex gap-2">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span>
              {t(`fields.${r.field}`, taxes)}
              {r.when && <span className="text-muted-foreground"> ({t(`when.${r.when}`, taxes)})</span>}
            </span>
          </li>
        ))}
      </ul>
      <ul className="mt-3 space-y-1 text-sm text-muted-foreground">
        <li>{t(sample.gaplessNumbering ? 'gapless' : 'unique')}</li>
        <li>{t('retention', { years: sample.retentionYears })}</li>
        {sample.simplifiedThreshold && <li>{t('simplified', { amount: amount(sample.simplifiedThreshold) })}</li>}
        {sample.smallBusiness && <li>{t('smallBusiness', { amount: amount({ amount: sample.smallBusiness.threshold, currency: sample.smallBusiness.currency }), ...taxes })}</li>}
        {sample.homeCurrencyTaxRequired && <li>{t('homeCurrency', { ...taxes, currency: sample.currency })}</li>}
      </ul>
    </div>
  );
}

/**
 * What an invoice in the visitor's country must show, from its pack, for the
 * pages written for Czechia and Slovakia (your-first-invoice and the like).
 * Nothing for CZ and SK, which those pages describe themselves, nor before
 * the browser's clock sets the day the rules are read for.
 */
export function VisitorCountryRules({ defaultCountry, today: serverToday, className }: { defaultCountry: string; today?: string; className?: string }) {
  const { country } = useMarketingCountry(defaultCountry);
  const locale = useLocale();
  // The server's day, when given, puts the rules in the first HTML; the browser's clock then takes over.
  const [today, setToday] = useState<string | null>(serverToday ?? null);
  useEffect(() => setToday(isoDay(new Date())), []);
  const lang = locale === 'cs' || locale === 'sk' ? locale : 'en';
  const sample = useMemo(() => (today ? countryInvoiceSample(country, today, lang) : null), [country, today, lang]);
  if (!sample) return null;
  const countryName = new Intl.DisplayNames([intlLocale(locale)], { type: 'region' }).of(country) ?? country;
  return (
    <div className={cn('rounded-xl border border-border bg-card p-5', className)}>
      <CountryRules sample={sample} countryName={countryName} className="mt-0" />
    </div>
  );
}
