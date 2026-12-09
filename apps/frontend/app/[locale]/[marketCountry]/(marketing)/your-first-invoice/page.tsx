import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { CalendarX2, Copy, FilePen, Hash, PlayCircle, Receipt, UserX } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { CheckList, NextPages, NumberedSteps, PageIntro, ToolLinks } from '@/components/learn-page';
import { faqLd, FaqList, IconCards } from '@/components/segment-page';
import { ShareQr } from '@/components/share-qr';
import { CountryOnly, CountryVariants } from '@/components/marketing-country-gate';
import { VisitorCountryRules } from '@/components/public-tools/country-sample-invoice';
import { templateLawCountry } from '@/lib/marketing-copy';
import { toolToday } from '@/lib/tool-countries';
import { VisitorTax } from '@/components/visitor-tax';
import { Link } from '@/i18n/navigation';
import { breadcrumbLd, jsonLd, publicPageMetadata } from '@/lib/seo';
import { SITE_NAME } from '@/lib/site';
import { buttonClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';

const PATH = '/your-first-invoice';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'learnPages.firstInvoice' });
  return publicPageMetadata({ locale, path: PATH, title: t('seoTitle'), description: t('lead') });
}

const MISTAKES = [
  { icon: Receipt, key: 'vatShown' },
  { icon: Hash, key: 'numbering' },
  { icon: UserX, key: 'buyer' },
  { icon: CalendarX2, key: 'dates' },
  { icon: FilePen, key: 'editing' },
  { icon: Copy, key: 'copies' }
] as const;

/** Steps whose Czech / Slovak body (IČO and the registers, the 15-day VAT rule) gets a general one elsewhere, by index. */
const OTHER_STEPS: Record<number, string> = { 0: 'details', 1: 'customer', 3: 'dates' };
/** Mistakes likewise, under `countryAware.firstInvoice.mistakes`. */
const OTHER_MISTAKES = { buyer: true, dates: true };
/** FAQ items about the IČO and the CZ / SK due-date limits, by index. */
const CZ_SK_FAQ = [2, 3];

/**
 * For someone who has never issued an invoice: what it must contain in
 * Czechia and Slovakia, the steps, the usual mistakes, then the guest
 * invoice (no account) or the demo with an empty company.
 */
export default async function FirstInvoicePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('learnPages.firstInvoice');
  const tc = await getTranslations('learnPages.common');
  const ta = await getTranslations('countryAware.firstInvoice');
  const faq = t.raw('faq') as { q: string; a: string }[];
  const steps = t.raw('steps') as { title: string; body: string }[];
  // The server renders the page language's country (a Slovak reader sees the Slovak rules first).
  const defaultCountry = templateLawCountry(locale);
  const today = toolToday();
  const Tax = ({ k }: { k: string }) => <VisitorTax k={`firstInvoice.${k}`} defaultCountry={defaultCountry} today={today} />;
  const CzSk = ({ children, otherwise }: { children: ReactNode; otherwise: ReactNode }) => (
    <CountryOnly countries={['CZ', 'SK']} defaultCountry={defaultCountry} otherwise={otherwise}>
      {children}
    </CountryOnly>
  );
  const CountryCards = ({ order }: { order: readonly ('cz' | 'sk')[] }) => (
    <div className="mt-4 grid gap-4 lg:grid-cols-2">
      {order.map((country) => (
        <div key={country} className="rounded-xl border border-border bg-card p-5">
          <h3 className="font-bold">{t(`countries.${country}.title`)}</h3>
          <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('alwaysLabel')}</p>
          <CheckList className="mt-2" items={t.raw(`countries.${country}.always`) as string[]} />
          <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('vatLabel')}</p>
          <CheckList className="mt-2" items={t.raw(`countries.${country}.vat`) as string[]} />
          <p className="mt-4 text-xs text-muted-foreground">{t(`countries.${country}.law`)}</p>
        </div>
      ))}
    </div>
  );

  return (
    <section className="container max-w-5xl py-12 sm:py-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLd([
          breadcrumbLd(locale, [
            [SITE_NAME, '/'],
            [t('title'), PATH]
          ]),
          faqLd(faq)
        ])}
      />
      <PageIntro eyebrow={t('eyebrow')} title={t('title')} lead={<CzSk otherwise={ta('lead')}>{t('lead')}</CzSk>}>
        <Link href="/create-invoice" className={cn(buttonClass.primary, 'px-6 py-3')}>
          {t('guestCta')}
        </Link>
        <Link href={{ pathname: '/demo', query: { for: 'firstInvoice' } }} className={cn(buttonClass.secondary, 'px-6 py-3')}>
          <PlayCircle className="h-4 w-4" aria-hidden="true" />
          {t('demoCta')}
        </Link>
        <ShareQr className="py-3" />
      </PageIntro>

      <h2 className="mt-12 text-xl font-bold tracking-tight">{t('contentTitle')}</h2>
      <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
        <CzSk otherwise={<Tax k="contentLead" />}>{t('contentLead')}</CzSk>
      </p>
      {/* Czech and Slovak visitors see both countries, their own first; anyone else their own country's rules from the pack. */}
      <CountryVariants
        defaultCountry={defaultCountry}
        variantOf={{ CZ: 'cz', SK: 'sk' }}
        fallback="other"
        variants={{
          cz: <CountryCards order={['cz', 'sk']} />,
          sk: <CountryCards order={['sk', 'cz']} />,
          other: <VisitorCountryRules defaultCountry={defaultCountry} today={today} className="mt-4" />
        }}
      />

      <h2 className="mt-12 text-xl font-bold tracking-tight">{t('stepsTitle')}</h2>
      <CzSk otherwise={<NumberedSteps steps={steps.map((s, i) => (OTHER_STEPS[i] ? { ...s, body: ta(`steps.${OTHER_STEPS[i]}`) } : s))} />}>
        <NumberedSteps steps={steps} />
      </CzSk>

      <h2 className="mt-12 text-xl font-bold tracking-tight">{t('mistakesTitle')}</h2>
      <CzSk
        otherwise={
          <IconCards
            items={MISTAKES.map(({ icon, key }) =>
              key === 'vatShown'
                ? { icon, title: <Tax k="vatShownTitle" />, body: <Tax k="vatShownBody" /> }
                : { icon, title: t(`mistakes.${key}.title`), body: key in OTHER_MISTAKES ? ta(`mistakes.${key}`) : t(`mistakes.${key}.body`) }
            )}
          />
        }
      >
        <IconCards items={MISTAKES.map(({ icon, key }) => ({ icon, title: t(`mistakes.${key}.title`), body: t(`mistakes.${key}.body`) }))} />
      </CzSk>

      <div className="mt-12 rounded-2xl border border-primary/30 bg-primary/5 p-6 sm:p-8">
        <h2 className="text-xl font-bold tracking-tight">{t('ctaBox.title')}</h2>
        <p className="mt-2 max-w-3xl text-sm text-muted-foreground sm:text-base">{t('ctaBox.body')}</p>
        {/* The hero already offers the guest editor; this box is the one signup ask. */}
        <Link href="/signup" className={cn(buttonClass.primary, 'mt-4 w-full px-6 py-3 sm:w-auto')}>
          {tc('signup')}
        </Link>
      </div>

      {/* ARES, QR Platba, the Czech IBAN and the CZ / SK VAT tools: nothing for a visitor from elsewhere. */}
      <CzSk otherwise={null}>
        <ToolLinks
          locale={locale}
          title={tc('toolsTitle')}
          lead={tc('toolsLead')}
          calculators={['company-lookup', 'due-date', 'qr-payment', 'iban', 'vat']}
          features={['required-fields-check', 'company-lookup-ares', 'qr-payments']}
        />
      </CzSk>

      <NextPages
        title={tc('nextTitle')}
        items={[
          { href: '/invoicing-for-beginners', title: tc('pages.beginners.title'), body: tc('pages.beginners.body') },
          { href: '/invoicing-for-advanced', title: tc('pages.advanced.title'), body: tc('pages.advanced.body') }
        ]}
      />

      {/* The FAQPage data keeps the server's (Czech or Slovak) list; elsewhere the IČO and CZ / SK due-date answers go. */}
      <CzSk otherwise={<FaqList title={tc('faqTitle')} faq={faq.filter((_, i) => !CZ_SK_FAQ.includes(i))} />}>
        <FaqList title={tc('faqTitle')} faq={faq} />
      </CzSk>
    </section>
  );
}
