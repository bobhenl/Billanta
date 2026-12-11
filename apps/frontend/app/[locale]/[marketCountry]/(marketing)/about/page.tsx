import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { CountryOnly } from '@/components/marketing-country-gate';
import { ClosingCta } from '@/components/audience-page';
import { FaqList, faqEntries, faqLd } from '@/components/segment-page';
import { PLAN_LIMITS } from '@/lib/plans';
import { breadcrumbLd, jsonLd, publicPageMetadata, webPageLd } from '@/lib/seo';
import { SITE_NAME, SITE_URL } from '@/lib/site';

// The voice copy follows CHAT_BOTS_LIVE, a run-time value the image is built without.
export const revalidate = 3600;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'about' });
  return publicPageMetadata({ locale, path: '/about', title: t('seoTitle'), description: t('lead') });
}

/**
 * Real marketing copy (unlike the `legal/` placeholders) – see
 * apps/frontend/README.md for the distinction. Covers what Faktur is
 * (CZ/SK invoicing SaaS built on ARES/ISDOC, with an AI voice-to-invoice
 * feature: in-app dictation, plus Telegram/WhatsApp once CHAT_BOTS_LIVE is on), who it's for, and a
 * short "why we built this" narrative.
 */
export default async function AboutPage({ params }: { params: Promise<{ locale: string; marketCountry: string }> }) {
  const { locale, marketCountry } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('about');
  const tCta = await getTranslations('marketing.finalCta');
  const tFaq = await getTranslations('pageFaq');
  // Country-neutral answers, so the FAQ and its JSON-LD are the same in every variant.
  const faq = faqEntries(tFaq, 'about', { docs: PLAN_LIMITS.documents.free });
  // Outside Czechia and Slovakia the copy leaves out ARES, ISDOC, IČO and OSVČ; the metadata and JSON-LD keep the full text.
  const ta = await getTranslations('countryAware.about');
  const CzSk = ({ k }: { k: 'lead' | 'whatBody' | 'whoBody' | 'whyBody' }): ReactNode => (
    <CountryOnly countries={['CZ', 'SK']} defaultCountry={marketCountry} otherwise={ta(k)}>
      {t(k)}
    </CountryOnly>
  );

  return (
    <div className="container max-w-2xl py-12 sm:py-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLd([
          {
            ...webPageLd(locale, '/about', 'AboutPage', t('title'), t('lead')),
            about: { '@type': 'Organization', name: SITE_NAME, url: SITE_URL, logo: `${SITE_URL}/brand/logo.png` }
          },
          breadcrumbLd(locale, [
            [SITE_NAME, '/'],
            [t('title'), '/about']
          ]),
          faqLd(faq)
        ])}
      />
      <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{t('title')}</h1>
      <p className="mt-3 text-muted-foreground sm:text-lg"><CzSk k="lead" /></p>

      <div className="mt-10 space-y-8">
        <section>
          <h2 className="text-lg font-bold">{t('whatTitle')}</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground"><CzSk k="whatBody" /></p>
        </section>

        <section>
          <h2 className="text-lg font-bold">{t('whoTitle')}</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground"><CzSk k="whoBody" /></p>
        </section>

        <section>
          <h2 className="text-lg font-bold">{t('whyTitle')}</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground"><CzSk k="whyBody" /></p>
        </section>
      </div>

      <FaqList title={tFaq('title')} faq={faq} />

      <ClosingCta title={tCta('title')} body={tCta('subtitle')} primary={{ href: '/signup', label: tCta('cta') }} />
    </div>
  );
}
