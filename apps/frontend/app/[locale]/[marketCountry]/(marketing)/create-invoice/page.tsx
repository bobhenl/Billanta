import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { jsonLd, publicPageMetadata } from '@/lib/seo';
import { SITE_NAME, SITE_URL } from '@/lib/site';
import { GuestAccountCta } from '@/components/account-cta';
import { FaqList, faqLd } from '@/components/segment-page';
import { openPackCountries } from '@/lib/open-countries';
import { intlLocale } from '@/i18n/locales';
import { GuestInvoiceForm } from './guest-invoice-form';
import { CountryOnly } from '@/components/marketing-country-gate';
import { templateLawCountry } from '@/lib/marketing-copy';

// Like the homepage: rebuilt at run time, so the country buttons come with the deployment's open
// countries (EXTRA_COUNTRIES is a run-time value) instead of appearing after load and pushing the form down.
export const revalidate = 3600;

/** FAQ items by index: the Czech / Slovak QR codes, and VAT payers with Slovakia and ARES. */
const CZ_SK_FAQ = [2, 3];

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

  const faq = t.raw('faq.items') as { q: string; a: string }[];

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
    faqLd(faq)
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
      {/* The QR Platba / PAY by square and ARES answers are Czech and Slovak only; the FAQPage data keeps them. */}
      <CountryOnly
        countries={['CZ', 'SK']}
        defaultCountry={templateLawCountry(locale)}
        otherwise={<FaqList title={t('faq.title')} faq={faq.filter((_, i) => !CZ_SK_FAQ.includes(i))} />}
      >
        <FaqList title={t('faq.title')} faq={faq} />
      </CountryOnly>
    </section>
  );
}
