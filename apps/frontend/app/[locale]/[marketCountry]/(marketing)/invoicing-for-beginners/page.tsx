import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { BellRing, Handshake, Hash, PlayCircle, QrCode, ReceiptText, Scale } from 'lucide-react';
import { CountryOnly, CountryVariants } from '@/components/marketing-country-gate';
import { VisitorCountryRules } from '@/components/public-tools/country-sample-invoice';
import { templateLawCountry } from '@/lib/marketing-copy';
import { toolToday } from '@/lib/tool-countries';
import { VisitorTax } from '@/components/visitor-tax';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { CheckList, NextPages, NumberedSteps, PageIntro, ToolLinks } from '@/components/learn-page';
import { faqLd, FaqList, IconCards } from '@/components/segment-page';
import { ShareQr } from '@/components/share-qr';
import { Link } from '@/i18n/navigation';
import { breadcrumbLd, jsonLd, publicPageMetadata } from '@/lib/seo';
import { SITE_NAME } from '@/lib/site';
import { buttonClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';

const PATH = '/invoicing-for-beginners';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'learnPages.beginners' });
  return publicPageMetadata({ locale, path: PATH, title: t('seoTitle'), description: t('lead') });
}

const TOPICS = [
  { icon: ReceiptText, key: 'nonVat' },
  { icon: Handshake, key: 'firstCustomer' },
  { icon: Hash, key: 'numbering' },
  { icon: QrCode, key: 'payment' },
  { icon: BellRing, key: 'reminders' },
  { icon: Scale, key: 'tax' }
] as const;

/** Topics whose body speaks of the variable symbol, QR Platba or the flat tax get a general one elsewhere. */
const OTHER_TOPICS = { payment: true, tax: true };
const FLAT_TAX_FAQ = 2;
const VAT_NOTE_FAQ = 0;

/** The basics for a new sole trader who is not a VAT payer and has a first customer. */
export default async function BeginnersPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('learnPages.beginners');
  const tc = await getTranslations('learnPages.common');
  const ta = await getTranslations('countryAware.beginners');
  const faq = t.raw('faq') as { q: string; a: string }[];
  const month = t.raw('month') as { title: string; body: string }[];
  const defaultCountry = templateLawCountry(locale);
  const today = toolToday();
  const Tax = ({ k }: { k: string }) => <VisitorTax k={`beginners.${k}`} defaultCountry={defaultCountry} today={today} />;
  const CzSk = ({ children, otherwise }: { children: ReactNode; otherwise: ReactNode }) => (
    <CountryOnly countries={['CZ', 'SK']} defaultCountry={defaultCountry} otherwise={otherwise}>
      {children}
    </CountryOnly>
  );
  const topicCards = (other: boolean) =>
    TOPICS.map(({ icon, key }) =>
      other && key === 'nonVat'
        ? { icon, title: <Tax k="nonVatTitle" />, body: ta('nonVatBody') }
        : { icon, title: t(`topics.${key}.title`), body: other && key in OTHER_TOPICS ? ta(`topics.${key}`) : t(`topics.${key}.body`) }
    );
  const VatCards = ({ order }: { order: readonly ('cz' | 'sk')[] }) => (
    <div className="mt-4 grid gap-4 lg:grid-cols-2">
      {order.map((country) => (
        <div key={country} className="rounded-xl border border-border bg-card p-5">
          <h3 className="font-bold">{t(`vat.${country}.title`)}</h3>
          <CheckList className="mt-3" items={t.raw(`vat.${country}.points`) as string[]} />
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
      <PageIntro eyebrow={t('eyebrow')} title={t('title')} lead={<CzSk otherwise={<Tax k="lead" />}>{t('lead')}</CzSk>}>
        <Link href="/signup" className={cn(buttonClass.primary, 'px-6 py-3')}>
          {tc('signup')}
        </Link>
        <Link href={{ pathname: '/demo', query: { for: 'beginners' } }} className={cn(buttonClass.secondary, 'px-6 py-3')}>
          <PlayCircle className="h-4 w-4" aria-hidden="true" />
          {tc('demo')}
        </Link>
        <ShareQr className="py-3" />
      </PageIntro>

      <h2 className="mt-12 text-xl font-bold tracking-tight">{t('topicsTitle')}</h2>
      <CzSk otherwise={<IconCards items={topicCards(true)} />}>
        <IconCards items={topicCards(false)} />
      </CzSk>

      <h2 className="mt-12 text-xl font-bold tracking-tight">
        <CzSk otherwise={<Tax k="vatTitle" />}>{t('vatTitle')}</CzSk>
      </h2>
      {/* The CZ / SK thresholds for Czech and Slovak visitors (their own first), the visitor's own country's rules from the pack otherwise. */}
      <CountryVariants
        defaultCountry={defaultCountry}
        variantOf={{ CZ: 'cz', SK: 'sk' }}
        fallback="other"
        variants={{
          cz: (
            <>
              <p className="mt-2 max-w-3xl text-sm text-muted-foreground">{t('vatLead')}</p>
              <VatCards order={['cz', 'sk']} />
            </>
          ),
          sk: (
            <>
              <p className="mt-2 max-w-3xl text-sm text-muted-foreground">{t('vatLead')}</p>
              <VatCards order={['sk', 'cz']} />
            </>
          ),
          other: (
            <>
              <p className="mt-2 max-w-3xl text-sm text-muted-foreground">{ta('vatLead')}</p>
              <VisitorCountryRules defaultCountry={defaultCountry} today={today} className="mt-4" />
            </>
          )
        }}
      />

      <h2 className="mt-12 text-xl font-bold tracking-tight">{t('monthTitle')}</h2>
      <CzSk otherwise={<NumberedSteps steps={month.map((s, i) => (i === 0 ? { ...s, body: ta('setup') } : s))} className="lg:grid-cols-2" />}>
        <NumberedSteps steps={month} className="lg:grid-cols-2" />
      </CzSk>

      {/* Czech and Slovak tax calculators only. */}
      <CzSk otherwise={null}>
        <ToolLinks
          locale={locale}
          title={tc('toolsTitle')}
          lead={tc('toolsLead')}
          calculators={['flat-tax', 'self-employed-tax', 'slovak-self-employed-tax', 'minimum-advances', 'due-date']}
          features={['payment-reminders', 'qr-payments', 'quotes-and-proforma-invoices']}
        />
      </CzSk>

      <NextPages
        title={tc('nextTitle')}
        items={[
          { href: '/your-first-invoice', title: tc('pages.first.title'), body: tc('pages.first.body') },
          { href: '/invoicing-for-advanced', title: tc('pages.advanced.title'), body: tc('pages.advanced.body') },
          { href: '/for-schools', title: tc('pages.schools.title'), body: tc('pages.schools.body') },
          { href: '/team-roles', title: tc('pages.roles.title'), body: tc('pages.roles.body') }
        ]}
      />

      {/* The FAQPage data keeps the full list; the flat-tax answer is Czech (Slovak: flat-rate expenses) only, and the non-payer note answer cites Czech law. */}
      <CzSk
        otherwise={
          <FaqList
            title={tc('faqTitle')}
            faq={faq.map((x, i) => (i === VAT_NOTE_FAQ ? (ta.raw('faqNote') as { q: string; a: string }) : x)).filter((_, i) => i !== FLAT_TAX_FAQ)}
          />
        }
      >
        <FaqList title={tc('faqTitle')} faq={faq} />
      </CzSk>
    </section>
  );
}
