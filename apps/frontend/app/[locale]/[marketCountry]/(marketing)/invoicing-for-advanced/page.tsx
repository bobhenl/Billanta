import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { CountryOnly } from '@/components/marketing-country-gate';
import { templateLawCountry } from '@/lib/marketing-copy';
import { ArrowLeftRight, Building2, FileCheck2, FileText, Globe2, Landmark, PlayCircle, Repeat, Users, Webhook } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { LinkCards, NextPages, PageIntro, ToolLinks } from '@/components/learn-page';
import { faqLd, FaqList } from '@/components/segment-page';
import { ShareQr } from '@/components/share-qr';
import { Link } from '@/i18n/navigation';
import { breadcrumbLd, jsonLd, publicPageMetadata } from '@/lib/seo';
import { SITE_NAME } from '@/lib/site';
import { buttonClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';

const PATH = '/invoicing-for-advanced';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'learnPages.advanced' });
  return publicPageMetadata({ locale, path: PATH, title: t('seoTitle'), description: t('lead') });
}

/** Each topic links to the page that explains how Billanta handles it. */
const TOPICS = [
  { icon: FileCheck2, key: 'vat', href: '/features/vat-returns-epo' },
  { icon: ArrowLeftRight, key: 'reverseCharge', href: '/features/required-fields-check' },
  { icon: Globe2, key: 'foreign', href: '/features/foreign-currency-invoices' },
  { icon: Repeat, key: 'recurring', href: '/features/recurring-invoices' },
  { icon: Landmark, key: 'bank', href: '/features/payment-matching' },
  { icon: Webhook, key: 'api', href: '/features/api-webhooks' },
  { icon: Building2, key: 'companies', href: '/features/multiple-companies' },
  { icon: Users, key: 'roles', href: '/team-roles' },
  { icon: FileText, key: 'isdoc', href: '/features/isdoc' }
] as const;

/** Topic bodies with Czech terms (EPO, ČNB, DUZP, DIČ) and their general text under `countryAware.advanced`. */
const OTHER_BODIES = { vat: 'vat', foreign: 'foreign', reverseCharge: 'reverseCharge' } as const;

/** FAQ items by index: reverse charge (DIČ, Czech domestic cases), the ČNB exchange rate and the Czech control statement. */
const REVERSE_CHARGE_FAQ = 0;
const FOREIGN_CURRENCY_FAQ = 1;
const CONTROL_STATEMENT_FAQ = 2;

/** For VAT payers and growing companies: the topics past the first year. */
export default async function AdvancedPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('learnPages.advanced');
  const tc = await getTranslations('learnPages.common');
  const ta = await getTranslations('countryAware.advanced');
  const faq = t.raw('faq') as { q: string; a: string }[];
  const defaultCountry = templateLawCountry(locale);
  const CzSk = ({ children, otherwise }: { children: ReactNode; otherwise: ReactNode }) => (
    <CountryOnly countries={['CZ', 'SK']} defaultCountry={defaultCountry} otherwise={otherwise}>
      {children}
    </CountryOnly>
  );
  // Elsewhere ISDOC goes and the VAT card drops the Czech EPO forms.
  const topicCards = (other: boolean) =>
    TOPICS.filter(({ key }) => !(other && key === 'isdoc')).map(({ icon, key, href }) => ({
      icon,
      href,
      title: other && key === 'vat' ? ta('vatTitle') : t(`topics.${key}.title`),
      body: other && key in OTHER_BODIES ? ta(OTHER_BODIES[key as keyof typeof OTHER_BODIES]) : t(`topics.${key}.body`)
    }));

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
        <Link href="/signup" className={cn(buttonClass.primary, 'px-6 py-3')}>
          {tc('signup')}
        </Link>
        <Link href={{ pathname: '/demo', query: { for: 'advanced' } }} className={cn(buttonClass.secondary, 'px-6 py-3')}>
          <PlayCircle className="h-4 w-4" aria-hidden="true" />
          {tc('demo')}
        </Link>
        <ShareQr className="py-3" />
      </PageIntro>

      <h2 className="mt-12 text-xl font-bold tracking-tight">{t('topicsTitle')}</h2>
      <CzSk otherwise={<LinkCards more={tc('more')} items={topicCards(true)} />}>
        <LinkCards more={tc('more')} items={topicCards(false)} />
      </CzSk>

      <div className="mt-12 rounded-2xl border border-primary/30 bg-primary/5 p-6 sm:p-8">
        <h2 className="text-xl font-bold tracking-tight">{t('switch.title')}</h2>
        {/* Fakturoid and BitFaktura are Czech and Slovak apps. */}
        <CzSk otherwise={<p className="mt-2 max-w-3xl text-sm text-muted-foreground sm:text-base">{ta('switch')}</p>}>
          <p className="mt-2 max-w-3xl text-sm text-muted-foreground sm:text-base">{t('switch.body')}</p>
        </CzSk>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/features/switch-from-another-app" className={buttonClass.secondary}>
            {t('switch.cta')}
          </Link>
          <Link href="/compare" className={buttonClass.ghost}>
            {t('switch.compare')}
          </Link>
        </div>
      </div>

      {/* The calculators and guides follow Czech or Slovak rules. */}
      <CzSk otherwise={null}>
        <ToolLinks
          locale={locale}
          title={tc('toolsTitle')}
          lead={tc('toolsLead')}
          calculators={['vat', 'cnb-exchange-rates', 'company-lookup']}
          features={['accountant-export', 'audit-log', 'partial-payments', 'templates-and-bulk-invoicing', 'bilingual-invoices', 'data-backups']}
        />
      </CzSk>

      <NextPages
        title={tc('nextTitle')}
        items={[
          { href: '/team-roles', title: tc('pages.roles.title'), body: tc('pages.roles.body') },
          { href: '/for-accountants', title: tc('pages.accountants.title'), body: tc('pages.accountants.body') },
          { href: '/invoicing-for-beginners', title: tc('pages.beginners.title'), body: tc('pages.beginners.body') },
          { href: '/your-first-invoice', title: tc('pages.first.title'), body: tc('pages.first.body') }
        ]}
      />

      {/* The FAQPage data keeps the full list. Elsewhere the ČNB rate answer gets a general one and the control statement goes. */}
      <CzSk
        otherwise={
          <FaqList
            title={tc('faqTitle')}
            faq={faq.filter((_, i) => i !== CONTROL_STATEMENT_FAQ).map((x, i) => (i === FOREIGN_CURRENCY_FAQ ? { ...x, a: ta('foreignCurrency') } : i === REVERSE_CHARGE_FAQ ? { ...x, a: ta('reverseChargeFaq') } : x))}
          />
        }
      >
        <FaqList title={tc('faqTitle')} faq={faq} />
      </CzSk>
    </section>
  );
}
