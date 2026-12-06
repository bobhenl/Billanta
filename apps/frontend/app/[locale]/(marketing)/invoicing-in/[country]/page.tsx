import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ArrowRight, X } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { countryInvoiceSample, type CountryInvoiceSample } from '@faktur/cz-compliance';
import { CountryInvoiceDetails } from '@/components/public-tools/country-sample-invoice';
import { Link } from '@/i18n/navigation';
import { intlLocale } from '@/i18n/locales';
import { demoEnabled } from '@/lib/demo';
import { landingCountries } from '@/lib/open-countries';
import { jsonLd, publicPageMetadata, webPageLd } from '@/lib/seo';
import { buttonClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';

/**
 * "Invoicing in <country>" for a pack country this deployment opened
 * (EXTRA_COUNTRIES, read per request). Everything on it comes from the
 * country pack: currency, tax rates, business numbers, what an invoice must
 * show, e-invoicing mandates. That data differs per country, which is why
 * these pages exist at all; a country without sample parties or invoice
 * requirements gets no page (landingCountries, shared with the sitemap).
 * The page says plainly what Billanta does not do there (no tax filing, no
 * submission to an authority), so it never promises MTD, ELSTER and the like.
 * No BreadcrumbList: Home > this page is two rungs.
 */
type Params = { locale: string; country: string };

// EXTRA_COUNTRIES is read at runtime, so a page can't be built ahead.
export const dynamic = 'force-dynamic';

/** The country code for a URL segment, only in its one canonical (lowercase) spelling. */
function landingCode(segment: string): string | null {
  if (!/^[a-z]{2}$/.test(segment)) return null;
  const code = segment.toUpperCase();
  return landingCountries().includes(code) ? code : null;
}

const isoToday = () => new Date().toISOString().slice(0, 10);
const contentLang = (locale: string) => (locale === 'cs' || locale === 'sk' ? locale : 'en');

function texts(sample: CountryInvoiceSample, locale: string, fallbackTax: string) {
  const country = new Intl.DisplayNames([intlLocale(locale)], { type: 'region' }).of(sample.country) ?? sample.country;
  return { country, tax: sample.taxName ?? fallbackTax, currency: sample.currency };
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale, country: segment } = await params;
  const code = landingCode(segment);
  if (!code) return {};
  const t = await getTranslations({ locale, namespace: 'countryLanding' });
  const ts = await getTranslations({ locale, namespace: 'countrySample' });
  const sample = countryInvoiceSample(code, isoToday(), contentLang(locale));
  if (!sample) return {};
  const v = texts(sample, locale, ts('taxFallback'));
  return publicPageMetadata({ locale, path: `/invoicing-in/${segment}`, title: t('metaTitle', v), description: t('metaDescription', v) });
}

export default async function InvoicingInCountry({ params }: { params: Promise<Params> }) {
  const { locale, country: segment } = await params;
  const code = landingCode(segment);
  if (!code) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('countryLanding');
  const ts = await getTranslations('countrySample');
  const today = isoToday();
  const sample = countryInvoiceSample(code, today, contentLang(locale));
  // landingCountries() only lets in countries with a pack, so this is a type guard, not a second gate.
  if (!sample) notFound();
  const v =texts(sample, locale, ts('taxFallback'));
  const path = `/invoicing-in/${segment}`;
  const title = t('title', v);

  const currencyName = new Intl.DisplayNames([intlLocale(locale)], { type: 'currency' }).of(sample.currency) ?? sample.currency;
  const money = (x: { amount: number; currency: string }) => new Intl.NumberFormat(intlLocale(locale), { style: 'currency', currency: x.currency, maximumFractionDigits: 0 }).format(x.amount);
  const rates =
    sample.taxKind === 'none'
      ? t('noTax')
      : sample.rates.length
        ? sample.rates.map((r) => `${new Intl.NumberFormat(intlLocale(locale)).format(r)} %`).join(', ')
        : t('noNationalRate');
  const ids = sample.taxIds.map((x) => x.label);
  const dateExample = new Intl.DateTimeFormat(sample.formatLocale, { dateStyle: 'short' }).format(new Date(`${today}T12:00:00`));

  const glance: [string, string][] = [
    [t('currency'), `${currencyName} (${sample.currency})`],
    [t('taxRates', v), rates],
    ...(ids.length ? [[t('ids'), ids.join(', ')] as [string, string]] : []),
    ...(sample.registrationThreshold ? [[t('registration', v), money(sample.registrationThreshold)] as [string, string]] : []),
    [t('dateFormat'), dateExample]
  ];

  return (
    <div className="container max-w-4xl py-12 sm:py-16">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(webPageLd(locale, path, 'WebPage', title, t('lead', v)))} />
      <p className="text-sm font-semibold text-primary">{t('eyebrow')}</p>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">{title}</h1>
      <p className="mt-3 max-w-2xl text-muted-foreground sm:text-lg">{t('lead', v)}</p>

      <h2 className="mt-10 text-xl font-bold tracking-tight">{t('glanceTitle')}</h2>
      <dl className="mt-4 divide-y divide-border rounded-xl border border-border bg-card text-sm">
        {glance.map(([k, val]) => (
          <div key={k} className="grid gap-1 px-4 py-3 sm:grid-cols-3">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="font-medium sm:col-span-2">{val}</dd>
          </div>
        ))}
      </dl>

      {sample.einvoicing.length > 0 && (
        <>
          <h2 className="mt-10 text-xl font-bold tracking-tight">{t('einvoicingTitle')}</h2>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
            {sample.einvoicing.map((m) => (
              <li key={`${m.scope}-${m.model}-${m.from}`}>
                {t(m.from === 'in_force' ? 'einvoicingInForce' : 'einvoicingFrom', {
                  scope: t(`scope.${m.scope}`),
                  model: t(`model.${m.model}`),
                  from: m.from === 'in_force' ? '' : new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: 'long' }).format(new Date(`${m.from}T12:00:00`))
                })}
                {m.platform ? ` (${m.platform})` : ''}
              </li>
            ))}
          </ul>
        </>
      )}

      <h2 className="mt-10 text-xl font-bold tracking-tight">{t('sampleTitle')}</h2>
      <CountryInvoiceDetails country={code} today={today} sample={sample} />

      <h2 className="mt-12 text-xl font-bold tracking-tight">{t('doesTitle', v)}</h2>
      <p className="mt-2 text-sm leading-relaxed">{t('does', v)}</p>
      <h2 className="mt-8 text-xl font-bold tracking-tight">{t('notTitle', v)}</h2>
      <ul className="mt-3 space-y-2 text-sm">
        {(['notFiling', 'notSubmit', 'notAdvice'] as const).map((k) => (
          <li key={k} className="flex gap-2">
            <X className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>{t(k, v)}</span>
          </li>
        ))}
      </ul>

      {demoEnabled() && (
        <Link href={`/demo?country=${code}`} className={cn(buttonClass.secondary, 'mt-8 px-5 py-2.5')}>
          {t('ctaDemo', v)}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}
