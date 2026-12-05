import type { Metadata } from 'next';
import { ArrowRight, CreditCard, Landmark } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { FaqList, faqLd } from '@/components/segment-page';
import { ShareQr } from '@/components/share-qr';
import { Link } from '@/i18n/navigation';
import { breadcrumbLd, jsonLd, publicPageMetadata } from '@/lib/seo';
import { TRIAL_PLAN, trialDays } from '@/lib/plan';
import {
  BANK_TRANSFER_SURCHARGE_PERCENT,
  COMPARISON,
  COMPARISON_ADDONS,
  addonFaqParams,
  defaultCurrency,
  PACK_KEYS,
  PACKS,
  PLANS,
  RECURRING_ADDON_KEYS,
  RECURRING_ADDONS,
  type PlanKey
} from '@/lib/plans';
import { SITE_NAME, SITE_URL } from '@/lib/site';
import type { AddonItemCopy, AddonsCopy } from './pricing-addons';
import { PricingPlans, type CompareCopy, type PlanCopy } from './pricing-plans';

/**
 * Pricing: four plans (prices in lib/plans.ts, wording in `pricing.*`),
 * switchable between yearly / monthly billing and CZK / EUR. The currency
 * starts from the locale: koruna for Czech, euro for Slovak and English.
 */
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'pricing' });
  return publicPageMetadata({ locale, path: '/pricing', title: t('seoTitle'), description: t('metaDescription') });
}

export default async function PricingPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('pricing');
  const tDemo = await getTranslations('demo');
  const currency = defaultCurrency(locale);
  const trial = trialDays();

  const copy: Record<string, PlanCopy> = Object.fromEntries(
    PLANS.map((plan) => [
      plan.key,
      {
        name: t(`plans.${plan.key}.name`),
        tagline: t(`plans.${plan.key}.tagline`),
        cta: t(`plans.${plan.key}.cta`),
        features: t.raw(`plans.${plan.key}.features`) as string[]
      }
    ])
  );

  const number = new Intl.NumberFormat(locale);
  const comparison: CompareCopy = {
    title: t('compare.title'),
    feature: t('compare.feature'),
    yes: t('compare.yes'),
    no: t('compare.no'),
    swipe: t('compare.swipe'),
    groups: COMPARISON.map(({ group, rows }) => ({
      label: t(`compare.groups.${group}`),
      rows: rows.map(([row, cells]) => ({
        label: t(`compare.rows.${row}`),
        cells: cells.map((c) => (typeof c === 'number' ? number.format(c) : typeof c === 'string' ? t(`compare.cell.${c}`) : c)),
        hint: COMPARISON_ADDONS[row] ? t('compare.addonHint') : undefined
      }))
    }))
  };

  // "Free", "Start, Plus and Business": who may buy a pack or add-on.
  const planList = new Intl.ListFormat(locale, { type: 'conjunction' });
  const forPlans = (plans: readonly PlanKey[]) =>
    plans.length === PLANS.length ? t('addons.allPlans') : t('addons.forPlans', { plans: planList.format(plans.map((p) => t(`plans.${p}.name`))) });
  const addonItem = (kind: 'packs' | 'recurring', key: AddonItemCopy['key'], plans: readonly PlanKey[]): AddonItemCopy => ({
    key,
    name: t(`addons.${kind}.${key}.name`),
    body: t(`addons.${kind}.${key}.body`),
    plans: forPlans(plans)
  });
  const addons: AddonsCopy = {
    title: t('addons.title'),
    lead: t('addons.lead'),
    packsTitle: t('addons.packsTitle'),
    recurringTitle: t('addons.recurringTitle'),
    perMonth: t('perMonth'),
    transferPrice: t.raw('addons.transferPrice') as string,
    packs: PACK_KEYS.map((k) => addonItem('packs', k, PACKS[k].plans)),
    recurring: RECURRING_ADDON_KEYS.map((k) => addonItem('recurring', k, RECURRING_ADDONS[k].plans)),
    notes: [t('addons.notes.packs'), t('addons.notes.recurring'), t('addons.notes.payment', { percent: BANK_TRANSFER_SURCHARGE_PERCENT }), t('addons.notes.business')]
  };

  // Questions people ask before paying, mirrored 1:1 in FAQPage data.
  // Add-on prices in the answers come from the same catalogue as the cards.
  const faqParams = { percent: BANK_TRANSFER_SURCHARGE_PERCENT, ...addonFaqParams(currency, locale) };
  const faq = (t.raw('faq.items') as { q: string }[]).map(({ q }, i) => ({ q, a: t(`faq.items.${i}.a`, faqParams) }));

  // One Offer per plan at its yearly-billed monthly price, in the currency
  // this locale shows first. That is the card-subscription price, the one the
  // cards show as the headline; the dearer bank-transfer price is a secondary
  // line on the page and deliberately not a second Offer. Packs and add-ons
  // are listed on the page in the same currency, so they get an Offer each
  // too, at the card price shown; nothing the page does not show.
  const addonOffer = (item: AddonItemCopy, price: number) => ({
    '@type': 'Offer',
    name: item.name,
    price: String(price),
    priceCurrency: currency,
    url: `${SITE_URL}/${locale}/pricing#addons`
  });
  const structuredData = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: SITE_NAME,
      url: `${SITE_URL}/${locale}`,
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      offers: [
        ...PLANS.map((plan) => ({
          '@type': 'Offer',
          name: copy[plan.key]?.name ?? plan.key,
          price: String(plan.price[currency].yearly),
          priceCurrency: currency,
          url: `${SITE_URL}/${locale}/pricing`
        })),
        ...addons.packs.map((item) => addonOffer(item, PACKS[item.key as keyof typeof PACKS].price[currency])),
        ...addons.recurring.map((item) => addonOffer(item, RECURRING_ADDONS[item.key as keyof typeof RECURRING_ADDONS].price[currency]))
      ]
    },
    breadcrumbLd(locale, [
      [SITE_NAME, '/'],
      [t('title'), '/pricing']
    ]),
    faqLd(faq)
  ];

  return (
    <section className="container py-12 sm:py-16">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(structuredData)} />
      {/* Title and one line, then straight to the cards: the trial terms,
          VAT and the small print sit under the cards, where the prices they
          qualify are. */}
      <div className="max-w-2xl">
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{t('title')}</h1>
        <p className="mt-3 text-muted-foreground">{t('lead')}</p>
      </div>

      <PricingPlans
        plans={PLANS}
        copy={copy}
        locale={locale}
        initialCurrency={currency}
        labels={{
          yearly: t('yearly'),
          monthly: t('monthly'),
          yearlySave: t('yearlySave'),
          period: t('period'),
          currency: t('currency'),
          perMonth: t('perMonth'),
          billedYearly: t.raw('billedYearly') as string,
          billedMonthly: t('billedMonthly'),
          forever: t('forever'),
          popular: t('popular'),
          limitsNote: t('limitsNote'),
          aiCreditNote: t('aiCreditNote'),
          notes: [...(trial > 0 ? [t('trialNote', { days: trial, plan: t(`plans.${TRIAL_PLAN}.name`) })] : []), t('vatNote')],
          transferPrice: t.raw('transferPrice') as string
        }}
        comparison={comparison}
        addons={addons}
        trial={trial > 0 ? { plan: TRIAL_PLAN, label: t('trialCard', { days: trial }) } : null}
      />

      <h2 className="mt-10 text-xl font-bold tracking-tight">{t('methods.title')}</h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-primary/40 bg-card p-5">
          <h3 className="flex items-center gap-2 font-bold">
            <CreditCard className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            {t('methods.card.title')}
          </h3>
          <p className="mt-2 text-sm text-muted-foreground">{t('methods.card.body')}</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-5">
          <h3 className="flex items-center gap-2 font-bold">
            <Landmark className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            {t('methods.transfer.title')}
          </h3>
          <p className="mt-2 text-sm text-muted-foreground">{t('methods.transfer.body', { percent: BANK_TRANSFER_SURCHARGE_PERCENT })}</p>
          <p className="mt-1 text-xs text-muted-foreground">{t('transferCzkOnly')}</p>
        </div>
      </div>

      <FaqList title={t('faq.title')} faq={faq} />

      <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-2 text-sm">
          <Link href="/compare" className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline">
            {t('compareCompetitors')}
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
          <Link href="/demo" className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline">
            {tDemo('cta')}
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
        </div>
        <ShareQr />
      </div>
    </section>
  );
}
