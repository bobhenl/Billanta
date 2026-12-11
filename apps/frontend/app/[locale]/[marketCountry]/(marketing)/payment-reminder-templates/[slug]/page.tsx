import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { GuideSection } from '@/components/public-tools/guide-page';
import { LawLink } from '@/components/public-tools/invoice-template';
import { CzOnlyNotice, RelatedTools, ToolHeader } from '@/components/public-tools/parts';
import { AutoRemindersBox, ReminderTabs, reminderMetadata } from '@/components/public-tools/payment-reminder';
import { PreActionElsewhere, ReminderGenerator } from '@/components/public-tools/reminder-generator';
import { CountryOnly } from '@/components/marketing-country-gate';
import { FaqList, faqLd } from '@/components/segment-page';
import { contentLocale } from '@/i18n/locales';
import { guideFaq, type GuideQuestions } from '@/lib/template-faq';
import { templateLawCountry } from '@/lib/marketing-copy';
import { getReminder, isPublishedIn, REMINDERS } from '@/lib/public-tools';
import { breadcrumbLd, jsonLd, webPageLd } from '@/lib/seo';
import { SITE_NAME } from '@/lib/site';

/**
 * One payment reminder letter: when to send it, what belongs in it linked
 * to the law, the pitfalls, and the generator preset for this letter (it
 * gives the text to copy or a PDF). The pre-action notice is Czech only;
 * its sk URL shows the "Czech rules" notice pointing to the Slovak payment
 * demand.
 */
type Params = { locale: string; slug: string };
type Field = { name: string; text: string; rule?: string };
const CZ_SK = ['CZ', 'SK'];

// No `dynamicParams = false`: with the memory cacheHandler a cold cache made Next
// answer every prerendered slug with a cached 404. Unknown slugs hit notFound() below.

export function generateStaticParams() {
  return REMINDERS.map((x) => ({ slug: x.slug }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!getReminder(slug)) return {};
  return reminderMetadata(slug, locale);
}

export default async function PaymentReminderPage({ params }: { params: Promise<Params> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const x = getReminder(slug);
  if (!x) notFound();

  const t = await getTranslations('paymentReminders');
  const k = `items.${x.key}` as const;
  const path = `/payment-reminder-templates/${slug}`;
  if (!isPublishedIn(x, locale)) {
    return <CzOnlyNotice name={t(`${k}.name`)} path={path} skAlternative={{ href: '/payment-reminder-templates/payment-demand', name: t('items.demand.name') }} />;
  }

  const when = t.raw(`${k}.when`) as string[];
  const fields = t.raw(`${k}.fields`) as Field[];
  const pitfalls = t.raw(`${k}.pitfalls`) as string[];
  const letters = REMINDERS.filter((r) => isPublishedIn(r, locale));
  const others = letters.filter((r) => r.slug !== slug);
  const pill = 'text-sm hover:text-primary hover:underline';
  const tc = await getTranslations('countryAware.reminders');
  const law = templateLawCountry(locale);
  // The pre-action notice is a Czech court rule; the other two letters exist everywhere,
  // but a visitor from a pack country reads them without the Czech / Slovak statutory figures.
  const isPreAction = x.key === 'preAction';
  const neutralKey = x.key === 'preAction' ? null : x.key;
  const czSkOnly = (node: React.ReactNode) =>
    isPreAction ? (
      <CountryOnly countries={CZ_SK} defaultCountry={law}>
        {node}
      </CountryOnly>
    ) : (
      node
    );
  const texts = (when: string[], fields: Field[], pitfalls: string[], withRules: boolean) => (
    <>
      <GuideSection title={t('common.whenTitle')}>
        {when.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </GuideSection>
      <GuideSection title={t('common.fieldsTitle')}>
        <p className="text-muted-foreground">{t('common.fieldsLead')}</p>
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {fields.map((f) => (
            <li key={f.name} className="p-4">
              <p className="font-semibold">{f.name}</p>
              <p className="mt-1 text-muted-foreground">{f.text}</p>
              {withRules && f.rule && (
                <CountryOnly countries={[law]} defaultCountry={law}>
                  <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                    {f.rule.split(',').map((rule) => (
                      <LawLink key={rule} rule={rule.trim()} />
                    ))}
                  </p>
                </CountryOnly>
              )}
            </li>
          ))}
        </ul>
      </GuideSection>
      <GuideSection title={t('common.pitfallsTitle')}>
        <ul className="list-disc space-y-1.5 pl-5">
          {pitfalls.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </GuideSection>
    </>
  );
  const ownTexts = texts(when, fields, pitfalls, true);
  const neutralTexts = neutralKey
    ? texts(tc.raw(`items.${neutralKey}.when`) as string[], tc.raw(`items.${neutralKey}.fields`) as Field[], tc.raw(`items.${neutralKey}.pitfalls`) as string[], false)
    : null;
  // The FAQ answers from the same texts as the page above it: the Czech / Slovak ones, which the
  // server renders and the JSON-LD carries, or the neutral ones for a pack country. Only in cs, sk
  // and en: elsewhere the questions would be English fallback around translated answers.
  const tFaq = await getTranslations('pageFaq');
  const questions = tFaq.raw(`paymentReminder.items.${x.key}`) as GuideQuestions;
  const fieldsAnswer = (list: string) => tFaq('paymentReminder.fieldsAnswer', { list });
  const withFaq = contentLocale(locale) === locale;
  const faq = withFaq ? guideFaq(questions, { when, fields, pitfalls }, fieldsAnswer, locale) : [];
  const neutralFaq =
    withFaq && neutralKey
      ? guideFaq(
          questions,
          {
            when: tc.raw(`items.${neutralKey}.when`) as string[],
            fields: tc.raw(`items.${neutralKey}.fields`) as Field[],
            pitfalls: tc.raw(`items.${neutralKey}.pitfalls`) as string[]
          },
          fieldsAnswer,
          locale
        )
      : null;

  return (
    <article className="container py-12 sm:py-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLd([
          webPageLd(locale, path, 'WebPage', t(`${k}.title`), t(`${k}.description`)),
          breadcrumbLd(locale, [
            [SITE_NAME, '/'],
            [t('indexName'), '/payment-reminder-templates'],
            [t(`${k}.name`), path]
          ]),
          ...(faq.length ? [faqLd(faq)] : [])
        ])}
      />
      <ReminderTabs current={slug} />
      {isPreAction ? (
        // A Czech court rule: a visitor from a pack country gets a pointer to the payment demand instead.
        <CountryOnly countries={CZ_SK} defaultCountry={law} otherwise={<PreActionElsewhere law={law} name={t(`${k}.name`)} demandName={t('items.demand.name')} />}>
          <ToolHeader hubHref="/payment-reminder-templates" hubLabel={t('indexName')} name={t(`${k}.name`)} title={t(`${k}.title`)} lead={t(`${k}.lead`)} icon={x.icon} />
        </CountryOnly>
      ) : (
        <ToolHeader hubHref="/payment-reminder-templates" hubLabel={t('indexName')} name={t(`${k}.name`)} title={t(`${k}.title`)} lead={t(`${k}.lead`)} icon={x.icon} />
      )}

      {czSkOnly(
      <div className="mt-10 grid gap-10 lg:grid-cols-2 lg:items-start">
        <div className="min-w-0 lg:order-2">
          <ReminderGenerator kinds={letters.map((r) => r.key)} initialKind={x.key} />
        </div>

        <div className="min-w-0 space-y-10 lg:order-1">
          {neutralTexts ? (
            <CountryOnly countries={CZ_SK} defaultCountry={law} otherwise={neutralTexts}>
              {ownTexts}
            </CountryOnly>
          ) : (
            ownTexts
          )}
          <CountryOnly countries={[law]} defaultCountry={law} otherwise={<p className="text-xs text-muted-foreground">{tc('rulesNote')}</p>}>
            <p className="text-xs text-muted-foreground">{t('common.rulesNote')}</p>
          </CountryOnly>
        </div>
      </div>
      )}

      {faq.length > 0 &&
        czSkOnly(
          <div className="max-w-3xl">
            {neutralFaq ? (
              <CountryOnly countries={CZ_SK} defaultCountry={law} otherwise={<FaqList title={tFaq('title')} faq={neutralFaq} />}>
                <FaqList title={tFaq('title')} faq={faq} />
              </CountryOnly>
            ) : (
              <FaqList title={tFaq('title')} faq={faq} />
            )}
          </div>
        )}

      <div className="mt-12">
        <AutoRemindersBox />
      </div>

      <nav aria-label={t('common.otherTitle')} className="mt-12 border-t border-border pt-8">
        <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('common.otherTitle')}</h2>
        <ul className="mt-4 grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
          {others.map((r) => {
            const item = (
              <li key={r.slug}>
                <Link href={`/payment-reminder-templates/${r.slug}`} className={pill}>
                  {t(`items.${r.key}.name`)}
                </Link>
              </li>
            );
            return r.key === 'preAction' ? (
              <CountryOnly key={r.slug} countries={CZ_SK} defaultCountry={law}>
                {item}
              </CountryOnly>
            ) : (
              item
            );
          })}
          <li>
            <Link href="/invoice-templates" className={pill}>
              {t('common.invoiceTemplates')}
            </Link>
          </li>
          <li>
            <Link href="/payment-reminder-templates" className="text-sm font-semibold text-primary hover:underline">
              {t('common.allTemplates')} →
            </Link>
          </li>
        </ul>
      </nav>
      <div className="mt-12">
        <RelatedTools current={slug} />
      </div>
    </article>
  );
}
