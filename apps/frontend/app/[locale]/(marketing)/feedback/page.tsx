import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { FULL_LOCALES } from '@/i18n/locales';
import { FeedbackBoard } from '@/components/feedback-board';
import { fetchPublicFeedback } from '@/lib/feedback';
import { jsonLd, publicPageMetadata, webPageLd } from '@/lib/seo';

export const revalidate = 60;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'feedback' });
  // The items are written by users in their own language; only the full UI languages are worth indexing.
  return publicPageMetadata({ locale, path: '/feedback', title: t('seoTitle'), description: t('lead'), locales: FULL_LOCALES });
}

/**
 * Public feedback board and roadmap, after VoxelRank's: signed-in users
 * send ideas and vote, anyone can read. Items appear only after staff
 * approve them, and bug reports are never shown here.
 */
export default async function FeedbackPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('feedback');
  const items = await fetchPublicFeedback();

  return (
    <section className="container max-w-4xl py-12 sm:py-16">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(webPageLd(locale, '/feedback', 'WebPage', t('title'), t('lead')))} />
      <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{t('title')}</h1>
      <p className="mt-3 max-w-2xl text-muted-foreground sm:text-lg">{t('lead')}</p>
      <FeedbackBoard items={items} />
    </section>
  );
}
