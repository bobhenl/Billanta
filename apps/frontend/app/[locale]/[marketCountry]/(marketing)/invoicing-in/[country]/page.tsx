import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { ArrowRight, ExternalLink, X } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { countryDeadlineList, countryInvoiceSample, countryPack, type CountryInvoiceSample, type CountryPack } from '@faktur/cz-compliance';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { CountryCities } from '@/components/public-tools/country-cities';
import { CountryMoreLinks } from '@/components/public-tools/country-more-links';
import { CountryInvoiceDetails } from '@/components/public-tools/country-sample-invoice';
import { UsSalesTaxSection } from '@/components/public-tools/us-sales-tax';
import { Link } from '@/i18n/navigation';
import { intlLocale } from '@/i18n/locales';
import { landingPath } from '@/lib/country-links';
import { nativeText, packDeadlineText, packTaxIdLabel } from '@/lib/pack-labels';
import { countryComparePath, countryHomeMetaVars, countryHomePrice, countryLookupRegistry } from '@/lib/country-home';
import { demoEnabled } from '@/lib/demo';
import { landingCountries } from '@/lib/open-countries';
import { jsonLd, publicPageMetadata, webPageLd } from '@/lib/seo';
import { SITE_NAME } from '@/lib/site';
import { taxValues, type TaxForms, type TaxPhrases } from '@/lib/tax-names';
import { countryInText, countryToolPath, toolCountries } from '@/lib/tool-countries';
import { buttonClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';

/**
 * "Invoicing in <country>" for a pack country this deployment opened
 * (EXTRA_COUNTRIES, read per request). Everything on it comes from the
 * country pack: currency, tax rates, business numbers, what an invoice must
 * show, e-invoicing mandates, how businesses get paid, the next tax
 * deadlines and the sources. That data differs per country, which is why
 * these pages exist at all; a country without sample parties or invoice
 * requirements gets no page (landingCountries, shared with the sitemap).
 * The page says plainly what Billanta does not do there (no tax filing, no
 * submission to an authority), so it never promises MTD, ELSTER and the like.
 * The payment section only claims the QR codes the PDF really prints
 * (EPC for euro invoices, the Swiss QR-bill; see invoice-pdf.service.ts).
 * Breadcrumb Home > Invoicing by country > <country>: three rungs, so the
 * row and its BreadcrumbList are both drawn (components/breadcrumbs.tsx),
 * the middle rung labelled from the hub's own title key.
 * The US page adds the sales-tax section (components/public-tools/us-sales-tax.tsx).
 * Below the links: the country's city pages (lib/cities), when it has any.
 *
 * This is the one indexable home of each country, so it also carries what
 * Billanta itself means there (lib/country-home.ts): the price /pricing
 * opens with for that country, the register the customer lookup asks, and
 * the competitor comparison next to the country's other pages. The title
 * and snippet name the country, its tax and that price, and depend on the
 * country and locale only, not on the visitor's [marketCountry] variant.
 */
type Params = { locale: string; country: string };

// EXTRA_COUNTRIES is read at runtime, so a page can't be built ahead.
export const dynamic = 'force-dynamic';

/** How many upcoming deadlines the page lists; the full year is on the tax calendar page. */
const NEXT_DEADLINES = 4;

/** The country code for a URL segment, only in its one canonical (lowercase) spelling. */
function landingCode(segment: string): string | null {
  if (!/^[a-z]{2}$/.test(segment)) return null;
  const code = segment.toUpperCase();
  return landingCountries().includes(code) ? code : null;
}

const isoToday = () => new Date().toISOString().slice(0, 10);
const contentLang = (locale: string) => (locale === 'cs' || locale === 'sk' ? locale : 'en');

/**
 * `country` is the name as it reads inside a sentence ("Invoicing in the
 * United States"): every countryLanding string puts it after a preposition.
 * `name` is the bare name, for where it stands alone (the breadcrumb).
 */
function texts(sample: CountryInvoiceSample, locale: string, taxes: TaxForms & { Tax: string }) {
  const name = new Intl.DisplayNames([intlLocale(locale)], { type: 'region' }).of(sample.country) ?? sample.country;
  return { country: countryInText(sample.country, locale, name), name, ...taxes, currency: sample.currency };
}

/** Text the pack gives in the country's language and English: the own one first, the English one in brackets when it differs. */
function ownAndEnglish(text: Record<string, string | undefined> & { en: string }): string {
  const own = Object.entries(text).find(([l, v]) => l !== 'en' && v)?.[1];
  return own && own !== text.en ? `${own} (${text.en})` : text.en;
}

/** The next deadlines from today, this year's list and next year's, in the order of the tax calendar page. */
function upcomingDeadlines(code: string, today: string) {
  const year = Number(today.slice(0, 4));
  return [...(countryDeadlineList(code, year) ?? []), ...(countryDeadlineList(code, year + 1) ?? [])].filter((d) => d.date >= today).slice(0, NEXT_DEADLINES);
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale, country: segment } = await params;
  const code = landingCode(segment);
  if (!code) return {};
  const t = await getTranslations({ locale, namespace: 'countryLanding' });
  const ts = await getTranslations({ locale, namespace: 'countrySample' });
  // Country and locale only, never the [marketCountry] variant: every variant gets the same title and snippet.
  const meta = countryHomeMetaVars(code, locale, (await getTranslations({ locale })).raw('taxNames') as TaxPhrases, ts('taxFallback'), isoToday());
  if (!meta) return {};
  const { vars, descriptionKey } = meta;
  return publicPageMetadata({ locale, path: `/invoicing-in/${segment}`, title: t('metaTitle', vars), description: t(descriptionKey, vars) });
}

export default async function InvoicingInCountry({ params }: { params: Promise<Params> }) {
  const { locale, country: segment } = await params;
  const code = landingCode(segment);
  if (!code) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('countryLanding');
  const ts = await getTranslations('countrySample');
  const tHub = await getTranslations('countryHub');
  const tRegistry = await getTranslations('registry');
  const tDeadlines = await getTranslations('packDeadlines');
  const today = isoToday();
  const sample = countryInvoiceSample(code, today, contentLang(locale));
  const pack = countryPack(code);
  // landingCountries() only lets in countries with a pack, so this is a type guard, not a second gate.
  if (!sample || !pack) notFound();
  // The tax declined for the page language (lib/tax-names.ts), not the pack's English name.
  const taxes = taxValues(code, locale, (await getTranslations()).raw('taxNames') as TaxPhrases, ts('taxFallback'));
  const v = texts(sample, locale, taxes);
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
  const ids = pack.taxIds.map((spec) => packTaxIdLabel(ts, code, spec, taxes));
  const dateExample = new Intl.DateTimeFormat(sample.formatLocale, { dateStyle: 'short' }).format(new Date(`${today}T12:00:00`));
  const day = (iso: string, style: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(intlLocale(locale), { ...style, timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));
  const languages = new Intl.DisplayNames([intlLocale(locale)], { type: 'language' });

  const glance: [string, ReactNode][] = [
    [t('currency'), `${currencyName} (${sample.currency})`],
    [t('taxRates', v), rates],
    ...(ids.length ? [[t('ids'), ids.join(', ')] as [string, ReactNode]] : []),
    // The register the customer search of a company there asks first, labelled as in the app's own picker.
    [t('lookupRow'), tRegistry(`options.${countryLookupRegistry(code)}`)],
    ...(sample.registrationThreshold ? [[t('registration', v), money(sample.registrationThreshold)] as [string, ReactNode]] : []),
    ...(pack.invoice.title ? [[t('docTitle'), ownAndEnglish(pack.invoice.title.standard)] as [string, ReactNode]] : []),
    ...glanceLanguage(pack, t('language'), (l) => languages.of(l) ?? l),
    ...(pack.defaults ? [[t('paymentTerms'), t('paymentTermsDays', { days: pack.defaults.paymentTermsDays })] as [string, ReactNode]] : []),
    ...(pack.defaults ? [[t('taxYear'), day(`2001-${pack.defaults.fiscalYearStart}`, { day: 'numeric', month: 'long' })] as [string, ReactNode]] : []),
    ...(pack.cashRounding
      ? [
          [
            t('cashRounding'),
            t('cashRoundingValue', {
              step: new Intl.NumberFormat(intlLocale(locale), { style: 'currency', currency: pack.currency, minimumFractionDigits: pack.cashRounding < 1 ? 2 : 0 }).format(pack.cashRounding)
            })
          ] as [string, ReactNode]
        ]
      : []),
    [t('dateFormat'), dateExample]
  ];

  const price = countryHomePrice(code, locale);
  const compare = countryComparePath(code);
  const deadlines = upcomingDeadlines(code, today);
  const calendar = toolCountries('tax-calendar').includes(code) ? countryToolPath('tax-calendar', code) : null;

  return (
    <div className="container max-w-4xl py-12 sm:py-16">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(webPageLd(locale, path, 'WebPage', title, t('lead', v)))} />
      <Breadcrumbs
        locale={locale}
        label={tHub('breadcrumb')}
        crumbs={[
          [SITE_NAME, '/'],
          [tHub('title'), '/invoicing-in'],
          [v.name, path]
        ]}
      />
      <h1 className="mt-6 text-3xl font-extrabold tracking-tight sm:text-4xl">{title}</h1>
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

      <h2 className="mt-10 text-xl font-bold tracking-tight">{t('einvoicingTitle')}</h2>
      {sample.einvoicing.length > 0 ? (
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
      ) : (
        <p className="mt-3 text-sm">{t('einvoicingNone', v)}</p>
      )}

      <h2 className="mt-10 text-xl font-bold tracking-tight">{t('sampleTitle')}</h2>
      <CountryInvoiceDetails country={code} today={today} sample={sample} />

      <TaxIds pack={pack} locale={locale} v={v} />
      <GettingPaid pack={pack} v={v} />
      {code === 'US' && <UsSalesTaxSection locale={locale} />}

      {deadlines.length > 0 && (
        <section>
          <h2 className="mt-12 text-xl font-bold tracking-tight">{t('deadlinesTitle', v)}</h2>
          <ul className="mt-3 divide-y divide-border rounded-xl border border-border bg-card text-sm">
            {deadlines.map((d) => {
              const text = packDeadlineText(tDeadlines, locale, code, d, taxes);
              return (
                <li key={`${d.date}-${d.kind}`} className="grid gap-1 px-4 py-3 sm:grid-cols-3">
                  <time dateTime={d.date} className="font-medium tabular-nums">
                    {day(d.date, { dateStyle: 'long' })}
                  </time>
                  <span className="sm:col-span-2" lang={text.translated || d.title[locale] ? undefined : 'en'}>
                    {text.title}
                    {text.note && <span className="block text-muted-foreground">{text.note}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
          {calendar && (
            <p className="mt-3 text-sm">
              <Link href={calendar} className="font-medium text-primary hover:underline">
                {t('deadlinesLink', v)} →
              </Link>
            </p>
          )}
        </section>
      )}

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

      <h2 className="mt-12 text-xl font-bold tracking-tight">{t('priceTitle', v)}</h2>
      <p className="mt-2 text-sm leading-relaxed">
        {price.onSale ? t('priceFrom', { price: price.price }) : t('priceNotOnSale', v)}
        {price.onSale && price.currency !== sample.currency && <> {t('priceCharged', { charge: price.currency, currency: sample.currency })}</>}{' '}
        <Link href="/pricing" className="font-medium text-primary hover:underline">
          {t('pricingLink')} →
        </Link>
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/signup" className={cn(buttonClass.primary, 'px-5 py-2.5')}>
          {t('ctaSignup')}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
        {demoEnabled() && (
          <Link href={`/demo?country=${code}`} className={cn(buttonClass.secondary, 'px-5 py-2.5')}>
            {t('ctaDemo', v)}
          </Link>
        )}
      </div>

      <div className="mt-12">
        <CountryMoreLinks code={code} locale={locale} current={landingPath(code)} extra={compare ? [{ href: compare, label: t('more.compare', v) }] : []} />
      </div>

      <CountryCities code={code} country={v.country} />

      {pack.sources.length > 0 && (
        <aside className="mt-12 space-y-2 rounded-xl border border-border bg-card p-4 text-sm">
          <h2 className="font-semibold">{t('sourcesTitle', { date: day(pack.verifiedAt, { dateStyle: 'long' }) })}</h2>
          <ul className="space-y-1">
            {pack.sources.map((s) => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="noopener" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                  {s.title}
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        </aside>
      )}
    </div>
  );
}

/** The language row: the languages the law requires, else the pack's note (English only, so marked as such). */
function glanceLanguage(pack: CountryPack, label: string, name: (code: string) => string): [string, ReactNode][] {
  const rule = pack.invoice.language;
  if (rule?.required?.length) return [[label, rule.required.map(name).join(', ')]];
  if (rule?.note) return [[label, <span key="note" lang="en">{rule.note}</span>]];
  return [];
}

type Vars = TaxForms & { country: string; name: string; Tax: string; currency: string };

/** Every number a business of the country can have, its format and whether the invoice must show it. */
async function TaxIds({ pack, locale, v }: { pack: CountryPack; locale: string; v: Vars }) {
  if (pack.taxIds.length === 0) return null;
  const t = await getTranslations('countryLanding');
  return (
    <section>
      <h2 className="mt-12 text-xl font-bold tracking-tight">{t('idsTitle', v)}</h2>
      <p className="mt-2 text-sm text-muted-foreground">{t('idsLead', v)}</p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[32rem] text-left text-sm">
          <thead className="text-muted-foreground">
            <tr className="border-b border-border">
              <th className="py-2 pr-4 font-medium">{t('idCol')}</th>
              <th className="py-2 pr-4 font-medium">{t('kindCol')}</th>
              <th className="py-2 pr-4 font-medium">{t('exampleCol')}</th>
              <th className="py-2 font-medium">{t('invoiceCol')}</th>
            </tr>
          </thead>
          <tbody>
            {pack.taxIds.map((spec) => (
              <tr key={spec.key ?? spec.kind} className="border-b border-border/60 align-top">
                <td className="py-2 pr-4 font-medium">
                  {spec.source ? (
                    <a href={spec.source.url} target="_blank" rel="noopener" className="text-primary hover:underline" title={spec.source.title}>
                      {nativeText(spec.label, pack.locales)}
                    </a>
                  ) : (
                    nativeText(spec.label, pack.locales)
                  )}
                </td>
                <td className="py-2 pr-4">{t(`idKind.${spec.kind}`, v)}</td>
                <td className="py-2 pr-4 font-mono">{spec.example}</td>
                <td className="py-2">{t(spec.requiredOnInvoice ? 'onInvoice' : 'notOnInvoice')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm">
        {pack.registry && (
          <>
            {t('registry')}{' '}
            <a href={pack.registry.url} target="_blank" rel="noopener" className="font-medium text-primary hover:underline">
              {pack.registry.name}
            </a>
            .{' '}
          </>
        )}
        <Link href="/calculators/company-lookup" className="font-medium text-primary hover:underline">
          {t('lookup')}
        </Link>
      </p>
    </section>
  );
}

/** Account format, the usual ways to pay, the payment reference and the QR code Billanta prints, from pack.payments. */
async function GettingPaid({ pack, v }: { pack: CountryPack; v: Vars }) {
  const t = await getTranslations('countryLanding');
  const name = (m: string) => (t.has(`method.${m}`) ? t(`method.${m}`) : null);
  const methods = pack.payments.localMethods.map(name).filter((m): m is string => !!m);
  const reference = pack.payments.reference === 'sepa_rf' ? 'refRf' : pack.payments.reference === 'fi_reference' ? 'refNumber' : pack.payments.reference === 'free_text' ? 'refFree' : null;
  return (
    <section>
      <h2 className="mt-12 text-xl font-bold tracking-tight">{t('payTitle', v)}</h2>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed">
        <li>{t(pack.payments.iban ? 'payIban' : 'payDomestic', v)}</li>
        {methods.length > 0 && <li>{t('payMethods', { ...v, methods: methods.join(', ') })}</li>}
        {reference && <li>{t(reference, v)}</li>}
        {(pack.payments.qr ?? []).map((q) => {
          if (q === 'epc') return <li key={q}>{t('qrEpc', v)}</li>;
          if (q === 'swiss_qr') return <li key={q}>{t('qrSwiss', v)}</li>;
          const scheme = name(q);
          return scheme ? <li key={q}>{t('qrOther', { ...v, scheme })}</li> : null;
        })}
        <li>
          {t('customMethods')}{' '}
          <Link href="/features/custom-payment-methods" className="font-medium text-primary hover:underline">
            {t('customMethodsLink')}
          </Link>
        </li>
      </ul>
    </section>
  );
}
