import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { AutoRemindersBox, ReminderTabs } from '@/components/public-tools/payment-reminder';
import { ReminderGenerator } from '@/components/public-tools/reminder-generator';
import { CountryOnly } from '@/components/marketing-country-gate';
import { FaqList, faqEntries, faqLd } from '@/components/segment-page';
import { contentLocale } from '@/i18n/locales';
import { FEATURE_MIN_PLAN } from '@/lib/plans';
import { templateLawCountry } from '@/lib/marketing-copy';
import { isPublishedIn, REMINDERS } from '@/lib/public-tools';
import { toolPageMetadata } from '@/lib/public-tool-meta';
import { routing } from '@/i18n/routing';
import { jsonLd } from '@/lib/seo';
import { SITE_URL } from '@/lib/site';

/**
 * Hub of the payment reminder templates ("vzor upomínky"): the letters, the
 * generator with every letter published in this language, and the pitch
 * for automatic reminders. Like the other hubs it carries an ItemList and
 * no two-rung BreadcrumbList. The FAQ answers for the law country's rules
 * (interest, the court route), so it shows only there, and only in cs, sk
 * and en, where it is written rather than English fallback.
 */
type Params = { locale: string };
const HUB = { locales: routing.locales };
/** The `how` step about going to court: the Czech pre-action notice, or the Slovak court route. */
const PRE_ACTION_STEP = 2;

function HowSteps({ steps }: { steps: string[] }) {
  return (
    <ol className="mt-4 space-y-3">
      {steps.map((step, i) => (
        <li key={step} className="flex gap-3 text-sm leading-relaxed">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">{i + 1}</span>
          <span>{step}</span>
        </li>
      ))}
    </ol>
  );
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale } = await params;
  return toolPageMetadata({
    locale,
    path: '/payment-reminder-templates',
    tool: HUB,
    titleKey: 'paymentReminders.indexTitle',
    descriptionKey: 'paymentReminders.indexDescription'
  });
}

export default async function PaymentRemindersHub({ params }: { params: Promise<Params> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('paymentReminders');
  const letters = REMINDERS.filter((x) => isPublishedIn(x, locale));
  const how = t.raw('how') as string[];
  const tc = await getTranslations('countryAware.reminders');
  const law = templateLawCountry(locale);
  const hasPreAction = letters.some((x) => x.key === 'preAction');
  const tFaq = await getTranslations('pageFaq');
  const tPlan = await getTranslations('billing.planNames');
  const faq = contentLocale(locale) === locale ? faqEntries(tFaq, 'paymentReminders', { plan: tPlan(FEATURE_MIN_PLAN.auto_reminders) }) : [];

  const itemList = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: t('indexName'),
    itemListElement: letters.map((x, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: t(`items.${x.key}.title`),
      url: `${SITE_URL}/${locale}/payment-reminder-templates/${x.slug}`
    }))
  };

  return (
    <section className="container py-12 sm:py-16">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(faq.length ? [itemList, faqLd(faq)] : itemList)} />
      <ReminderTabs />
      <h1 className="max-w-3xl text-3xl font-extrabold tracking-tight sm:text-4xl">{t('indexTitle')}</h1>
      {/* The pre-action notice is a Czech court rule: elsewhere the lead and the list stop at the demand. */}
      {hasPreAction ? (
        <CountryOnly countries={['CZ']} defaultCountry={law} otherwise={<p className="mt-3 max-w-2xl text-muted-foreground sm:text-lg">{tc('indexLead')}</p>}>
          <p className="mt-3 max-w-2xl text-muted-foreground sm:text-lg">{t('indexLead')}</p>
        </CountryOnly>
      ) : (
        <p className="mt-3 max-w-2xl text-muted-foreground sm:text-lg">{t('indexLead')}</p>
      )}

      <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {letters.map((x, i) => {
          const Icon = x.icon;
          const card = (
            <li key={x.slug}>
              <Link
                href={`/payment-reminder-templates/${x.slug}`}
                className="group flex h-full gap-4 rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/40"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('step', { n: i + 1 })}</span>
                  <span className="mt-0.5 block font-semibold group-hover:text-primary">{t(`items.${x.key}.name`)}</span>
                  <span className="mt-1 block text-sm text-muted-foreground">{t(`items.${x.key}.lead`)}</span>
                </span>
              </Link>
            </li>
          );
          return x.key === 'preAction' ? (
            <CountryOnly key={x.slug} countries={['CZ']} defaultCountry={law}>
              {card}
            </CountryOnly>
          ) : (
            card
          );
        })}
      </ul>

      <div className="mt-12 grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
        <div className="min-w-0">
          <ReminderGenerator kinds={letters.map((x) => x.key)} initialKind="reminder" />
        </div>
        <div className="min-w-0 space-y-6">
          <div>
            <h2 className="text-xl font-semibold">{t('howTitle')}</h2>
            {/* The pre-action step and the rules note are Czech (or Slovak) law; elsewhere the steps stop at the demand. */}
            <CountryOnly countries={[law]} defaultCountry={law} otherwise={<HowSteps steps={how.filter((_, i) => i !== PRE_ACTION_STEP)} />}>
              <HowSteps steps={how} />
            </CountryOnly>
          </div>
          <CountryOnly countries={[law]} defaultCountry={law} otherwise={<p className="text-xs text-muted-foreground">{tc('rulesNote')}</p>}>
            <p className="text-xs text-muted-foreground">{t('common.rulesNote')}</p>
          </CountryOnly>
        </div>
      </div>

      {faq.length > 0 && (
        <CountryOnly countries={[law]} defaultCountry={law}>
          <div className="max-w-3xl">
            <FaqList title={tFaq('title')} faq={faq} />
          </div>
        </CountryOnly>
      )}

      <div className="mt-12">
        <AutoRemindersBox />
      </div>
    </section>
  );
}
