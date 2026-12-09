import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { ArrowRight, CreditCard, Landmark } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { FaqList, faqLd } from '@/components/segment-page';
import { CountryVariants } from '@/components/marketing-country-gate';
import { ShareQr } from '@/components/share-qr';
import { ComparisonAvailableOnly } from '@/components/compare-country-scope';
import { compareMarketCountry } from '@/lib/marketing-copy';
import { intlLocale } from '@/i18n/locales';
import { Link } from '@/i18n/navigation';
import { breadcrumbLd, jsonLd, publicPageMetadata } from '@/lib/seo';
import { TRIAL_PLAN, trialDays } from '@/lib/plan';
import {
  BANK_TRANSFER_SURCHARGE_PERCENT,
  addonFaqParams,
  PACK_KEYS,
  PACKS,
  PLANS,
  RECURRING_ADDON_KEYS,
  RECURRING_ADDONS,
  type PlanKey
} from '@/lib/plans';
import { pricingCaps, pricingCountries, pricingMetaParams } from '@/lib/pricing-caps';
import { addonApplies, addonCurrencyFor, initialCurrency, planPrice } from '@/lib/pricing-country';
import { paymentCopyKeys } from '@/lib/billing-offer';
import { compareCopy } from '@/lib/plan-comparison';
import { SITE_NAME, SITE_URL } from '@/lib/site';
import type { AddonItemCopy, AddonsCopy } from './pricing-addons';
import { PricingPlans, type CompareCopy, type PlanCopy } from './pricing-plans';

/**
 * Pricing: four plans (prices in lib/plans.ts, wording in `pricing.*`),
 * switchable between yearly / monthly billing, the company's country and
 * the currency. The country starts from the locale (defaultCountryFor, as
 * in the guest invoice form) and decides the currency and which lines are
 * true there (lib/pricing-country.ts). Still one URL per locale: the
 * markup describes the default country, the switch only changes the view.
 */

// The country picker lists the countries switched on at run time (EXTRA_COUNTRIES).
export const revalidate = 3600;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'pricing' });
  // The prices the page opens with, so the snippet never quotes another list.
  return publicPageMetadata({ locale, path: '/pricing', title: t('seoTitle'), description: t('metaDescription', pricingMetaParams(locale)) });
}

export default async function PricingPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('pricing');
  const tDemo = await getTranslations('demo');
  const trial = trialDays();
  const { countries, defaultCountry } = pricingCountries(locale);
  const caps = Object.fromEntries(countries.map((c) => [c, pricingCaps(c)]));
  // Named here, not in the browser: ICU versions disagree on some names (Node's "Hongkong – ZAO
  // Číny" against a newer Chrome's "Hongkong"), and the picker's text then fails hydration.
  const regionNames = new Intl.DisplayNames([intlLocale(locale)], { type: 'region' });
  const countryNames = Object.fromEntries(countries.map((c) => [c, regionNames.of(c) ?? c]));
  const defaultCaps = caps[defaultCountry] ?? pricingCaps(defaultCountry);
  // What the page shows first (PricingPlans opens with initialCurrency too), so what its Offers say.
  const currency = initialCurrency(defaultCaps);
  const addonCurrency = addonCurrencyFor(currency);

  const copy: Record<string, PlanCopy> = Object.fromEntries(
    PLANS.map((plan) => [
      plan.key,
      {
        name: t(`plans.${plan.key}.name`),
        tagline: t(`plans.${plan.key}.tagline`),
        taglinePack: t.has(`plans.${plan.key}.taglinePack`) ? t(`plans.${plan.key}.taglinePack`) : undefined,
        cta: t(`plans.${plan.key}.cta`),
        features: t.raw(`plans.${plan.key}.features`) as Record<string, string>
      }
    ])
  );

  // {country} and {form} are filled in the browser for the picked country.
  const comparison: CompareCopy = compareCopy(t, locale);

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
    notes: paymentCopyKeys(true).pricingAddonNotes.map((key) => t(key, { percent: BANK_TRANSFER_SURCHARGE_PERCENT })),
    notesPack: paymentCopyKeys(false).pricingAddonNotes.map((key) => t(key)),
    currencyNote: t.raw('addons.currencyNote') as string
  };

  // Questions people ask before paying, mirrored 1:1 in FAQPage data.
  // Add-on prices in the answers come from the same catalogue as the cards.
  // An item with `aOther` names Czech or Slovak features (ISDOC and ARES, the
  // partner split) in `a`; the default country picks the answer that is true
  // for it, so the FAQ and its FAQPage data never promise them elsewhere.
  const faqParams = { percent: BANK_TRANSFER_SURCHARGE_PERCENT, ...addonFaqParams(addonCurrency, locale) };
  const faqItems = t.raw('faq.items') as { q: string; qOther?: string; aOther?: string }[];
  const faqFor = (countryCaps: typeof defaultCaps) => {
    // 1: "excluding DPH" is the Czech and Slovak name of the tax; elsewhere it is just tax (qOther too).
    const otherAnswer: Record<number, boolean> = { 0: !countryCaps.legacy, 1: !countryCaps.legacy, 8: !addonApplies('extra_partner', countryCaps) };
    // Item 3 is about paying by bank transfer, which only Czech and Slovak companies can.
    return faqItems
      .map(({ q, qOther, aOther }, i) => ({ q: qOther && otherAnswer[i] ? qOther : q, a: t(`faq.items.${i}.${aOther && otherAnswer[i] ? 'aOther' : 'a'}`, faqParams), i }))
      .filter(({ i }) => i !== 3 || paymentCopyKeys(countryCaps.legacy).transfer)
      .map(({ q, a }) => ({ q, a }));
  };
  const faq = faqFor(defaultCaps);
  // The visible FAQ follows the visitor's country (a visitor from Ireland on /cs gets the
  // answers true for Ireland); the FAQPage data stays on the default country above.
  const faqVariant = (countryCaps: typeof defaultCaps) => `${countryCaps.legacy ? 'legacy' : 'pack'}-${addonApplies('extra_partner', countryCaps) ? 'partner' : 'solo'}`;
  const defaultFaqVariant = faqVariant(defaultCaps);
  const faqVariants: Record<string, ReactNode> = { [defaultFaqVariant]: <FaqList title={t('faq.title')} faq={faq} /> };
  for (const c of countries) faqVariants[faqVariant(caps[c]!)] ??= <FaqList title={t('faq.title')} faq={faqFor(caps[c]!)} />;

  // One Offer per plan at its yearly-billed monthly price, in the currency
  // the default country shows first. That is the card-subscription price, the
  // one the cards show as the headline; the dearer bank-transfer price is a
  // secondary line on the page and deliberately not a second Offer. Packs and
  // add-ons the default country gets are listed in the same currency, so they
  // get an Offer each too, at the card price shown. When the plans are in a
  // currency the add-ons have no price in (the proposed local prices), the
  // add-ons show in euro, and are left out here so one list never mixes
  // currencies. Nothing the page does not show by default.
  const addonOffers = addonCurrency === currency;
  const addonOffer = (item: AddonItemCopy, price: number) => ({
    '@type': 'Offer',
    name: item.name,
    price: String(price),
    priceCurrency: addonCurrency,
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
          price: String(planPrice(plan, currency, defaultCaps.tier).yearly),
          priceCurrency: currency,
          url: `${SITE_URL}/${locale}/pricing`
        })),
        ...(addonOffers
          ? [
              ...addons.packs.filter((item) => addonApplies(item.key, defaultCaps)).map((item) => addonOffer(item, PACKS[item.key as keyof typeof PACKS].price[addonCurrency])),
              ...addons.recurring
                .filter((item) => addonApplies(item.key, defaultCaps))
                .map((item) => addonOffer(item, RECURRING_ADDONS[item.key as keyof typeof RECURRING_ADDONS].price[addonCurrency]))
            ]
          : [])
      ]
    },
    breadcrumbLd(locale, [
      [SITE_NAME, '/'],
      [t('title'), '/pricing']
    ]),
    faqLd(faq)
  ];

  // The trial and tax lines under the cards; trialNote/vatNote name the IČO and DPH, so they are Czech and Slovak only.
  const pricingNotes = (legacy: boolean) => {
    const [trialKey, vatKey] = paymentCopyKeys(legacy).pricingNotes as [string, string];
    return [...(trial > 0 ? [t(trialKey, { days: trial, plan: t(`plans.${TRIAL_PLAN}.name`) })] : []), t(vatKey)];
  };
  const paymentMethods = (transfer: boolean) => (
    <div className={transfer ? 'mt-4 grid gap-3 sm:grid-cols-2' : 'mt-4 max-w-xl'}>
      <div className="rounded-2xl border border-primary/40 bg-card p-5">
        <h3 className="flex items-center gap-2 font-bold">
          <CreditCard className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          {t('methods.card.title')}
        </h3>
        <p className="mt-2 text-sm text-muted-foreground">{t('methods.card.body')}</p>
      </div>
      {transfer && (
        <div className="rounded-2xl border border-border bg-card p-5">
          <h3 className="flex items-center gap-2 font-bold">
            <Landmark className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            {t('methods.transfer.title')}
          </h3>
          <p className="mt-2 text-sm text-muted-foreground">{t('methods.transfer.body', { percent: BANK_TRANSFER_SURCHARGE_PERCENT })}</p>
          <p className="mt-1 text-xs text-muted-foreground">{t('transferCzkOnly')}</p>
        </div>
      )}
    </div>
  );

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
        countries={countries}
        countryNames={countryNames}
        caps={caps}
        initialCountry={defaultCountry}
        labels={{
          country: t('countryLabel'),
          standards: t.raw('standards') as Record<string, string>,
          packTax: t.raw('packTax') as Record<string, string>,
          limitsNotePack: t('limitsNotePack'),
          notOnSale: t('notOnSale'),
          yearly: t('yearly'),
          monthly: t('monthly'),
          yearlySave: t.raw('yearlySavePercent') as string,
          yearlySaveUpTo: t.raw('yearlySaveUpTo') as string,
          savePerYear: t.raw('savePerYear') as string,
          insteadOf: t.raw('insteadOf') as string,
          period: t('period'),
          currency: t('currency'),
          perMonth: t('perMonth'),
          billedYearly: t.raw('billedYearly') as string,
          billedMonthly: t('billedMonthly'),
          forever: t('forever'),
          popular: t('popular'),
          limitsNote: t('limitsNote'),
          aiCreditNote: t('aiCreditNote'),
          notes: pricingNotes(true),
          notesPack: pricingNotes(false),
          transferPrice: t.raw('transferPrice') as string,
          packHint: t.raw('packHint') as Record<string, string>
        }}
        comparison={comparison}
        addons={addons}
        trial={trial > 0 ? { plan: TRIAL_PLAN, label: t('trialCard', { days: trial }) } : null}
      />

      <h2 className="mt-10 text-xl font-bold tracking-tight">{t('methods.title')}</h2>
      {/* Bank transfer and its surcharge are for Czech and Slovak companies only. */}
      <CountryVariants
        defaultCountry={defaultCountry}
        variantOf={Object.fromEntries(countries.map((c) => [c, paymentCopyKeys(caps[c]!.legacy).transfer ? 'transfer' : 'card']))}
        fallback={paymentCopyKeys(defaultCaps.legacy).transfer ? 'transfer' : 'card'}
        variants={{ transfer: paymentMethods(true), card: paymentMethods(false) }}
      />

      <CountryVariants
        defaultCountry={defaultCountry}
        variantOf={Object.fromEntries(countries.map((c) => [c, faqVariant(caps[c]!)]))}
        fallback={defaultFaqVariant}
        variants={faqVariants}
      />

      <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-2 text-sm">
          {/* The comparison names Czech and Slovak apps; no use to a visitor from elsewhere. */}
          <ComparisonAvailableOnly marketCountry={compareMarketCountry(locale)}>
            <Link href="/compare" className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline">
              {t('compareCompetitors')}
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Link>
          </ComparisonAvailableOnly>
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
