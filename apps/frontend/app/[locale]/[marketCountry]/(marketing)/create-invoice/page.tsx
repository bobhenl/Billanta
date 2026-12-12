import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { jsonLd, publicPageMetadata } from '@/lib/seo';
import { SITE_NAME, SITE_URL } from '@/lib/site';
import { GuestAccountCta } from '@/components/account-cta';
import { FaqList, faqLd } from '@/components/segment-page';
import { openPackCountries } from '@/lib/open-countries';
import { intlLocale } from '@/i18n/locales';
import { GuestInvoiceForm } from './guest-invoice-form';
import { CountryVariants } from '@/components/marketing-country-gate';
import { Link } from '@/i18n/navigation';
import { GUEST_FAQ_VARIANT_OF, GUEST_FAQ_VARIANTS, guestFaqVariant, type GuestFaqVariant } from '@/lib/guest-faq';
import { pricingCountries } from '@/lib/pricing-caps';

// Like the homepage: rebuilt at run time, so the country buttons come with the deployment's open
// countries (EXTRA_COUNTRIES is a run-time value) instead of appearing after load and pushing the form down.
export const revalidate = 3600;

/**
 * Public "invoice without registration" tool: a full invoice form whose PDF
 * the backend renders statelessly (`POST /api/v1/public/guest-invoice/pdf`).
 * Indexable – it's a useful page on its own and the main search intent
 * ("faktura online zdarma bez registrace") it answers.
 */
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'guestInvoice' });
  return publicPageMetadata({ locale, path: '/create-invoice', title: t('seoTitle'), description: t('seoDescription') });
}

export default async function GuestInvoicePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const openCountries = openPackCountries();
  // Named on the server so the browser's ICU cannot change the hydrated text (see GuestInvoiceForm).
  const regionNames = new Intl.DisplayNames([intlLocale(locale)], { type: 'region' });
  const countryNames = Object.fromEntries(['CZ', 'SK', ...openCountries].map((c) => [c, regionNames.of(c) ?? c]));
  const t = await getTranslations('guestInvoice');

  type Faq = { q: string; a: string }[];
  const faqs = Object.fromEntries(GUEST_FAQ_VARIANTS.map((v) => [v, t.raw(`faq.${v}`) as Faq])) as Record<GuestFaqVariant, Faq>;
  // The variant the server renders first (the locale's own country, as on /pricing) is the one the FAQPage data describes.
  const { defaultCountry } = pricingCountries(locale);

  const structuredData = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: `${t('heading')} – ${SITE_NAME}`,
      url: `${SITE_URL}/${locale}/create-invoice`,
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      inLanguage: locale,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'CZK' }
    },
    faqLd(faqs[guestFaqVariant(defaultCountry)])
  ];

  return (
    <section className="container max-w-5xl py-10 sm:py-14 lg:max-w-7xl">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(structuredData)} />
      <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{t('heading')}</h1>
      <p className="mt-3 max-w-2xl text-base text-muted-foreground sm:text-lg">{t('lead')}</p>
      <GuestAccountCta />
      {/* Clarity (consent-gated session recording on public pages) must
          never record what visitors type here: names, addresses, amounts,
          the AI prompt. data-clarity-mask hides the whole subtree. */}
      <div data-clarity-mask="true">
        <GuestInvoiceForm openCountries={openCountries} countryNames={countryNames} />
      </div>
      {/* Czech rules (ARES, QR Platba, EET), Slovak rules (RPO, PAY by square, eKasa) or neither, by the visitor's country. */}
      <CountryVariants
        defaultCountry={defaultCountry}
        variantOf={GUEST_FAQ_VARIANT_OF}
        fallback="intl"
        variants={Object.fromEntries(GUEST_FAQ_VARIANTS.map((v) => [v, <FaqList key={v} title={t('faq.title')} faq={faqs[v]} />]))}
      />
      <p className="mt-6 text-sm text-muted-foreground">
        {t('faq.professionsLead')}{' '}
        <Link href="/guides/invoicing-by-profession" className="font-medium text-primary hover:underline">
          {t('faq.professionsLink')}
        </Link>
      </p>
    </section>
  );
}
