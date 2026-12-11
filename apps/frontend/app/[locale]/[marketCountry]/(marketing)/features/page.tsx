import type { Metadata } from 'next';
import { ArrowRight, LockKeyhole } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { ByCountry, FeatureCardList } from '@/components/feature-country';
import { FaqList, faqEntries, faqLd } from '@/components/segment-page';
import { featureCards } from '@/lib/feature-copy';
import { featureVariant, isHomeCountry } from '@/lib/marketing-copy';
import { marketingCountryFacts } from '@/lib/marketing-facts';
import { FEATURE_MIN_PLAN, PLAN_LIMITS } from '@/lib/plans';
import { pricingCountries } from '@/lib/pricing-caps';
import { jsonLd, publicPageMetadata } from '@/lib/seo';
import { SITE_URL } from '@/lib/site';
import { buttonClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';

/** The audience pages, for visitors who are not the ones invoicing (an accountant, a coworking, a teacher). */
const AUDIENCES = [
  ['accountants', '/for-accountants'],
  ['partners', '/for-partners'],
  ['coworkings', '/for-coworkings'],
  ['schools', '/for-schools']
] as const;

/** Hub of the feature landing pages – one card (and one crawlable link) per feature. */
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'featurePages' });
  const tc = await getTranslations({ locale, namespace: 'featureCountry' });
  // The snippet describes the page the locale's default country gets: no ISDOC or Pohoda where the cards leave them out.
  const home = isHomeCountry(pricingCountries(locale).defaultCountry);
  return publicPageMetadata({ locale, path: '/features', title: t('indexSeoTitle'), description: home ? t('indexDescription') : tc('index.description') });
}

export default async function FeaturesIndexPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('featurePages');
  const tc = await getTranslations('featureCountry');
  const tFaq = await getTranslations('pageFaq');
  const tPlan = await getTranslations('billing.planNames');
  const faq = faqEntries(tFaq, 'features', {
    free: tPlan('free'),
    docs: PLAN_LIMITS.documents.free,
    ai: PLAN_LIMITS.ai_credits.free,
    plan: tPlan(FEATURE_MIN_PLAN.confidential_mode)
  });
  // The cards follow the visitor's country: a feature it does not get is left out, and the Czech banks,
  // registers and laws give way to what that country has. The server renders the locale's default country.
  const { defaultCountry, facts } = marketingCountryFacts(locale);
  const cards = await featureCards(locale);
  const shown = cards.flatMap((card) => {
    const variant = featureVariant(card.key, defaultCountry, facts[defaultCountry]!);
    const copy = variant ? (card.copies[variant] ?? card.copies.home) : null;
    return copy ? [{ slug: card.slug, name: copy.name }] : [];
  });

  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    // The cards the server renders, so the list names what the page shows.
    itemListElement: shown.map((f, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: f.name,
      url: `${SITE_URL}/${locale}/features/${f.slug}`
    }))
  };

  return (
    <section className="container py-12 sm:py-16">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd([structuredData, faqLd(faq)])} />
      <h1 className="max-w-3xl text-3xl font-extrabold tracking-tight sm:text-4xl">{t('indexHeading')}</h1>
      <p className="mt-3 max-w-2xl text-muted-foreground sm:text-lg">
        <ByCountry defaultCountry={defaultCountry} home={t('indexLead')} abroad={tc('index.lead')} />
      </p>

      {/* A full page load, not a client-side one: that page's stricter CSP only applies to a document fetched with it. */}
      <a
        href={`/${locale}/security/confidential`}
        className="group mt-8 flex items-start gap-4 rounded-xl border border-primary/30 bg-primary/5 p-5 transition-colors hover:border-primary/60"
      >
        <LockKeyhole className="mt-0.5 h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="flex items-center justify-between gap-2 text-base font-bold">
            {t('confidential.name')}
            <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" aria-hidden="true" />
          </span>
          <span className="mt-1.5 block text-sm leading-relaxed text-muted-foreground">{t('confidential.description')}</span>
        </span>
      </a>

      <FeatureCardList cards={cards} facts={facts} defaultCountry={defaultCountry} />

      <div className="mt-12">
        <Link href="/signup" className={cn(buttonClass.primary, 'w-full px-6 py-3 sm:w-auto')}>
          {t('cta')}
        </Link>
        <p className="mt-2 text-sm text-muted-foreground">{t('ctaNote')}</p>
        <p className="mt-4 text-sm text-muted-foreground">
          {t('demo.text')}{' '}
          <Link href="/demo" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">
            {t('demo.link')}
            <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </Link>
        </p>
      </div>

      <div className="max-w-3xl">
        <FaqList title={tFaq('title')} faq={faq} />
      </div>

      <nav aria-label={t('audiences.title')} className="mt-12 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-6 text-sm">
        <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('audiences.title')}</h2>
        {AUDIENCES.map(([key, href]) => (
          <Link key={key} href={href} className="font-medium text-primary hover:underline">
            {t(`audiences.${key}`)}
          </Link>
        ))}
      </nav>
    </section>
  );
}
