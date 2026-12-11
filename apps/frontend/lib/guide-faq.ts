import { getTranslations } from 'next-intl/server';

/**
 * The FAQs of the guides, for the guide pages and the guides hub. Where an
 * answer needs a figure (a turnover limit, a deadline in days) it is the
 * guide's own paragraph, read from the same message, so the FAQ can't quote
 * a different number than the text above it. The other answers are written
 * without figures.
 */
export type GuideFaq = { q: string; a: string }[];
type Section = { title: string; body: string };

/** The guides that have a FAQ, by their key in lib/public-tools.ts. */
export const GUIDE_FAQ_KEYS = ['vatFiling', 'identified', 'skEinvoicing'] as const;
export type GuideFaqKey = (typeof GUIDE_FAQ_KEYS)[number];

export async function guideFaq(key: GuideFaqKey, locale: string): Promise<GuideFaq> {
  const t = await getTranslations({ locale, namespace: `tools.guides.items.${key}` });
  if (key === 'skEinvoicing') return t.raw('faq') as GuideFaq;
  const sections = t.raw('sections') as Section[];
  if (key === 'identified') {
    const [who, , , payer] = sections;
    return [
      { q: t('faq.whatQ'), a: `${who!.body} ${(t.raw('who') as string[]).join(' ')}` },
      { q: t('faq.adsQ'), a: t('faq.adsA') },
      { q: t('faq.registerQ'), a: t('registration') },
      { q: t('faq.controlQ'), a: t('faq.controlA') },
      { q: t('faq.payerQ'), a: payer!.body }
    ];
  }
  const [, , summary, online] = sections;
  return [
    { q: t('faq.emptyQ'), a: t('faq.emptyA') },
    { q: t('faq.controlQ'), a: t('faq.controlA') },
    { q: t('faq.summaryQ'), a: summary!.body },
    { q: t('faq.onlineQ'), a: online!.body }
  ];
}
