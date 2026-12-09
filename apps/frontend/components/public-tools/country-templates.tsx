'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { countryPack } from '@faktur/cz-compliance';
import { useMarketingCountry } from '@/components/marketing-country';
import { CountryRules, SampleSheet } from '@/components/public-tools/country-sample-invoice';
import { ToolTabsStrip } from '@/components/public-tools/tool-tabs-strip';
import { intlLocale } from '@/i18n/locales';
import { Link } from '@/i18n/navigation';
import { countryTemplateFor, countryTemplateName, countryTemplates, countryTemplateSample, type CountryTemplate } from '@/lib/country-templates';
import { TEMPLATES } from '@/lib/public-tools';
import { taxForms, type TaxPhrases } from '@/lib/tax-names';
import { buttonClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';

/**
 * The invoice templates for a visitor from a pack country
 * (lib/country-templates.ts): the tab row, the hub's list and one template
 * page, each in the country's own terms, currency and tax. Rendered only as
 * CountryOnly's `otherwise` of the Czech / Slovak pages, so CZ and SK get
 * exactly the pages they had; the metadata and JSON-LD of those pages stay
 * the Czech ones in every variant.
 */

const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const iconOf = (slug: string) => TEMPLATES.find((x) => x.slug === slug)!.icon;

/** The pack's labels exist in cs / sk / en; other site languages read the English ones. */
function useCountryContext(law: string) {
  const locale = useLocale();
  const { country } = useMarketingCountry(law);
  const lang = locale === 'cs' || locale === 'sk' ? locale : 'en';
  const countryName = new Intl.DisplayNames([intlLocale(locale)], { type: 'region' }).of(country) ?? country;
  // The tax in every case a sentence may need: {tax}, {taxGen}, {taxDat}, {taxIns} (lib/tax-names.ts).
  const taxes = taxForms(country, lang, useTranslations().raw('taxNames') as TaxPhrases);
  return { country, lang, countryName, taxes };
}

function useTemplateName(country: string, lang: string) {
  const t = useTranslations('countryTemplates');
  const phrases = useTranslations().raw('taxNames') as TaxPhrases;
  return (x: CountryTemplate) => {
    const n = countryTemplateName(country, x.kind, lang, phrases);
    return t(`names.${n.key}` as 'names.plain', n.values);
  };
}

export function CountryTemplateTabs({ law, current }: { law: string; current?: string }) {
  const t = useTranslations('invoiceTemplates');
  const { country, lang } = useCountryContext(law);
  const name = useTemplateName(country, lang);
  const tabs = [
    { href: '/invoice-templates', label: t('indexName'), active: !current },
    ...(countryTemplates(country) ?? []).map((x) => ({ href: `/invoice-templates/${x.slug}`, label: name(x), active: x.slug === current }))
  ];
  return (
    <ToolTabsStrip storageKey="invoice-templates" label={t('menu')} className="mb-8 max-w-full overflow-x-auto overscroll-x-contain [scrollbar-width:thin]">
      <ul className="flex w-max gap-1 rounded-xl border border-border bg-card p-1">
        {tabs.map((tab) => (
          <li key={tab.href}>
            <Link
              href={tab.href}
              aria-current={tab.active ? 'page' : undefined}
              className={cn(
                'block whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold transition-colors',
                tab.active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
              )}
            >
              {tab.label}
            </Link>
          </li>
        ))}
      </ul>
    </ToolTabsStrip>
  );
}

/** The hub's heading and the country's template cards. */
export function CountryTemplatesHub({ law }: { law: string }) {
  const t = useTranslations('countryTemplates');
  const { country, lang, countryName, taxes } = useCountryContext(law);
  const name = useTemplateName(country, lang);
  const list = countryTemplates(country) ?? [];
  return (
    <>
      <h1 className="max-w-3xl text-3xl font-extrabold tracking-tight sm:text-4xl">{t('hubTitle', { country: countryName })}</h1>
      <p className="mt-3 max-w-2xl text-muted-foreground sm:text-lg">{t('hubLead', { country: countryName })}</p>
      <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((x) => {
          const Icon = iconOf(x.slug);
          return (
            <li key={x.slug}>
              <Link
                href={`/invoice-templates/${x.slug}`}
                className="group flex h-full gap-4 rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/40"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block font-bold group-hover:text-primary">{name(x)}</span>
                  <span className="mt-1.5 block text-sm leading-relaxed text-muted-foreground">{t(`leads.${x.kind}`, { ...taxes, country: countryName })}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/**
 * One template page for a pack country: its own heading, the sample from the
 * pack, when to use it, what the invoice must show and the editor preset. A
 * Czech template without a counterpart there (identified person, the
 * domestic reverse charge outside the EU) says so and points to the hub.
 */
export function CountryTemplatePage({ law, slug, czechName }: { law: string; slug: string; czechName: string }) {
  const t = useTranslations('countryTemplates');
  const ti = useTranslations('invoiceTemplates');
  const ts = useTranslations('countrySample');
  const { country, lang, countryName, taxes } = useCountryContext(law);
  const name = useTemplateName(country, lang);
  const tpl = countryTemplateFor(country, slug);
  const [today, setToday] = useState<string | null>(null);
  // The visitor's clock decides "today" (and so the rates in force), set after mount like the guest form.
  useEffect(() => setToday(isoDay(new Date())), []);
  const sample = useMemo(() => (tpl && today ? countryTemplateSample(country, tpl.kind, today, lang) : null), [tpl, country, today, lang]);

  if (!tpl) {
    return (
      <div className="max-w-2xl rounded-2xl border border-border bg-card p-6">
        <h1 className="text-2xl font-extrabold tracking-tight">{t('noticeTitle', { name: czechName })}</h1>
        <p className="mt-3 text-muted-foreground">{t('noticeText', { country: countryName })}</p>
        <Link href="/invoice-templates" className={cn(buttonClass.primary, 'mt-6 px-5 py-2.5')}>
          {t('noticeCta', { country: countryName })}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    );
  }

  const Icon = iconOf(slug);
  const others = (countryTemplates(country) ?? []).filter((x) => x.slug !== slug);
  const ref = `${(today ?? '2026').slice(0, 4)}-0041`;
  const notes = sample
    ? [
        ...(tpl.kind === 'proforma' ? [t('proformaNote')] : []),
        ...(tpl.kind === 'creditNote' ? [t('creditNoteNote', { ref })] : []),
        ...(tpl.kind === 'unregistered' && !sample.notes.length && taxes.tax ? [t('unregisteredNote', taxes)] : []),
        ...sample.notes
      ]
    : [];
  const title = tpl.kind === 'proforma' || tpl.kind === 'creditNote' || tpl.kind === 'unregistered' || tpl.kind === 'euReverseCharge' ? name(tpl) : null;
  const customerCountry = sample?.customerCountry ? new Intl.DisplayNames([intlLocale(lang)], { type: 'region' }).of(sample.customerCountry) : undefined;

  return (
    <>
      <nav aria-label="Breadcrumb" className="truncate text-sm text-muted-foreground">
        <Link href="/invoice-templates" className="hover:text-foreground">
          {ti('indexName')}
        </Link>
        <span className="mx-2">/</span>
        <span className="text-foreground">{name(tpl)}</span>
      </nav>
      <div className="mt-3 flex items-start gap-4 sm:mt-4">
        <span className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary sm:flex">
          <Icon className="h-6 w-6" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h1 className="max-w-3xl text-2xl font-extrabold tracking-tight sm:text-4xl">
            {name(tpl)} – {countryName}
          </h1>
          <p className="mt-2 max-w-2xl text-muted-foreground sm:mt-3 sm:text-lg">{t(`leads.${tpl.kind}`, { ...taxes, country: countryName })}</p>
        </div>
      </div>

      <div className="mt-10 grid gap-10 lg:grid-cols-2 lg:items-start">
        <div className="min-w-0 lg:order-2">
          {sample && today && (
            <SampleSheet sample={sample} today={today} countryName={countryName} title={title} notes={notes} noTax={sample.noTax} customerCountry={customerCountry} className="mt-0" />
          )}
          <div className="mt-5">
            <Link href={`/create-invoice?country=${country}&template=${slug}`} className={cn(buttonClass.primary, 'w-full px-5 py-2.5 sm:w-auto')}>
              {ts('cta', { country: countryName })}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
        <div className="min-w-0 space-y-10 lg:order-1">
          <section>
            <h2 className="text-xl font-bold tracking-tight">{ti('common.whenTitle')}</h2>
            <p className="mt-3 text-[15px] leading-7 text-foreground/90">{t(`when.${tpl.kind}`, { ...taxes, country: countryName })}</p>
          </section>
          {sample && <CountryRules sample={sample} countryName={countryName} className="mt-0" />}
          <p className="text-xs text-muted-foreground">{ts('disclaimer', { date: countryPack(country)?.verifiedAt ?? '' })}</p>
        </div>
      </div>

      <nav aria-label={ti('common.otherTitle')} className="mt-12 border-t border-border pt-8">
        <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{ti('common.otherTitle')}</h2>
        <ul className="mt-4 grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
          {others.map((x) => (
            <li key={x.slug}>
              <Link href={`/invoice-templates/${x.slug}`} className="text-sm hover:text-primary hover:underline">
                {name(x)}
              </Link>
            </li>
          ))}
          <li>
            <Link href="/invoice-templates" className="text-sm font-semibold text-primary hover:underline">
              {ti('common.allTemplates')} →
            </Link>
          </li>
        </ul>
      </nav>
    </>
  );
}
