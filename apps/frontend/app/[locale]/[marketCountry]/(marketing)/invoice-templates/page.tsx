import type { Metadata } from 'next';
import { ArrowRight, ListChecks } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { RemindersLink } from '@/components/public-tools/payment-reminder';
import { TemplateTabs } from '@/components/public-tools/invoice-template';
import { CountrySampleInvoice } from '@/components/public-tools/country-sample-invoice';
import { CountryOnly } from '@/components/marketing-country-gate';
import { FaqList, faqEntries, faqLd } from '@/components/segment-page';
import { contentLocale } from '@/i18n/locales';
import { CountryTemplateTabs } from '@/components/public-tools/country-templates';
import { TemplatesElsewhere } from '@/components/public-tools/templates-elsewhere';
import { templateLawCountry } from '@/lib/marketing-copy';
import { isPublishedIn, TEMPLATES } from '@/lib/public-tools';
import { toolPageMetadata } from '@/lib/public-tool-meta';
import { routing } from '@/i18n/routing';
import { jsonLd } from '@/lib/seo';
import { buttonClass } from '@/lib/ui-classes';
import { SITE_URL } from '@/lib/site';
import { cn } from '@/lib/utils';

/**
 * Hub of the invoice templates ("vzor faktury"). Published in every
 * language: cs and en follow Czech law, sk Slovak law. Like the guides hub
 * it carries an ItemList and no two-rung BreadcrumbList. The FAQ answers for
 * the same law, so it shows (and is marked up) only for the law country, and
 * only in cs, sk and en, where it is written rather than English fallback.
 */
type Params = { locale: string };
const HUB = { locales: routing.locales };
const CZ_SK = ['CZ', 'SK'];

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale } = await params;
  return toolPageMetadata({
    locale,
    path: '/invoice-templates',
    tool: HUB,
    titleKey: 'invoiceTemplates.indexTitle',
    descriptionKey: 'invoiceTemplates.indexDescription'
  });
}

export default async function InvoiceTemplatesHub({ params }: { params: Promise<Params> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('invoiceTemplates');
  const templates = TEMPLATES.filter((x) => isPublishedIn(x, locale));
  const how = t.raw('how') as string[];
  const law = templateLawCountry(locale);
  const tFaq = await getTranslations('pageFaq');
  const faq = contentLocale(locale) === locale ? faqEntries(tFaq, 'invoiceTemplates') : [];

  const itemList = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: t('indexName'),
    itemListElement: templates.map((x, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: t(`items.${x.key}.title`),
      url: `${SITE_URL}/${locale}/invoice-templates/${x.slug}`
    }))
  };

  return (
    <section className="container py-12 sm:py-16">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(faq.length ? [itemList, faqLd(faq)] : itemList)} />
      {/* Czechia and Slovakia keep the Czech / Slovak set; a pack country gets its own (lib/country-templates.ts). */}
      <CountryOnly countries={CZ_SK} defaultCountry={law} otherwise={<CountryTemplateTabs law={law} />}>
        <TemplateTabs />
      </CountryOnly>
      {/* The server HTML is the law country's page, as the metadata says; a visitor from elsewhere gets their own country's instead. */}
      <CountryOnly countries={[law]} defaultCountry={law} otherwise={<TemplatesElsewhere law={law} variant="hub" />}>
      <h1 className="max-w-3xl text-3xl font-extrabold tracking-tight sm:text-4xl">{t('indexTitle')}</h1>
      <p className="mt-3 max-w-2xl text-muted-foreground sm:text-lg">{t('indexLead')}</p>
      <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {templates.map((x) => {
          const Icon = x.icon;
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
                  <span className="block font-bold group-hover:text-primary">{t(`items.${x.key}.name`)}</span>
                  <span className="mt-1.5 block text-sm leading-relaxed text-muted-foreground">{t(`items.${x.key}.lead`)}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      </CountryOnly>
      {/* The templates above follow Czech (cs / en) or Slovak (sk) law; this one follows a country this deployment opened, or shows nothing. */}
      <CountrySampleInvoice />

      <div className="mt-12 max-w-3xl">
        <h2 className="text-xl font-bold tracking-tight">{t('howTitle')}</h2>
        <ol className="mt-4 space-y-3">
          {how.map((step, i) => (
            <li key={step} className="flex gap-3 text-sm leading-relaxed">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">{i + 1}</span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
        <Link href="/create-invoice" className={cn(buttonClass.primary, 'mt-6 px-5 py-2.5')}>
          {t('common.useButton')}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
        <CountryOnly countries={[law]} defaultCountry={law}>
          <p className="mt-6 text-xs text-muted-foreground">{t('common.rulesNote')}</p>
        </CountryOnly>
        {faq.length > 0 && (
          <CountryOnly countries={[law]} defaultCountry={law}>
            <FaqList title={tFaq('title')} faq={faq} />
          </CountryOnly>
        )}
      </div>

      <div className="mt-12 grid gap-4 md:grid-cols-2">
        <Link
          href="/calculators/invoice-requirements"
          className="group flex items-center gap-4 rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/40"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
            <ListChecks className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block font-semibold group-hover:text-primary">{t('requirementsLink.title')}</span>
            <span className="mt-1 block text-sm text-muted-foreground">{t('requirementsLink.text')}</span>
          </span>
          <ArrowRight className="ml-auto h-4 w-4 shrink-0 text-muted-foreground group-hover:text-primary" aria-hidden="true" />
        </Link>
        <RemindersLink />
      </div>
    </section>
  );
}
