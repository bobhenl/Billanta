import type { Metadata } from 'next';
import { Check } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { GuidePage, GuideSection, guideMetadata } from '@/components/public-tools/guide-page';
import { glossaryLinker } from '@/components/glossary-linker';
import { VatDeadlines } from '@/components/public-tools/vat-deadlines';
import { FaqList, faqLd } from '@/components/segment-page';
import { guideFaq } from '@/lib/guide-faq';
import { getGuide, isPublishedIn } from '@/lib/public-tools';
import { jsonLd } from '@/lib/seo';

const SLUG = 'vat-return-control-statement';
type Params = { locale: string };
type Section = { title: string; body: string };

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale } = await params;
  return guideMetadata(SLUG, locale);
}

export default async function VatFilingGuide({ params }: { params: Promise<Params> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  // Where the guide is not published (sk), GuidePage shows the Czech-rules
  // notice and the catalog has no body, so the body is not even read.
  if (!isPublishedIn(getGuide(SLUG)!, locale)) return <GuidePage slug={SLUG} locale={locale}>{null}</GuidePage>;

  const t = await getTranslations('tools.guides.items.vatFiling');
  const sections = t.raw('sections') as Section[];
  const steps = t.raw('steps') as string[];
  const before = t.raw('before') as string[];
  // Glossary terms are linked where they first appear on the page.
  const link = glossaryLinker(locale);
  const faq = await guideFaq('vatFiling', locale);
  const tGuides = await getTranslations('tools.guides');

  return (
    <GuidePage slug={SLUG} locale={locale}>
      {/* Exactly the entries of the FaqList at the end. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(faqLd(faq))} />
      <VatDeadlines />
      {sections.map((s) => (
        <GuideSection key={s.title} title={s.title}>
          <p>{link(s.body)}</p>
        </GuideSection>
      ))}
      <GuideSection title={t('stepsTitle')}>
        <ol className="space-y-3">
          {steps.map((s, i) => (
            <li key={s} className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">{i + 1}</span>
              <span>{link(s)}</span>
            </li>
          ))}
        </ol>
      </GuideSection>
      <GuideSection title={t('beforeTitle')}>
        <ul className="space-y-3">
          {before.map((s) => (
            <li key={s} className="flex gap-3">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <span>{link(s)}</span>
            </li>
          ))}
        </ul>
      </GuideSection>
      <section>
        <FaqList title={tGuides('faqTitle')} faq={faq} />
      </section>
    </GuidePage>
  );
}
