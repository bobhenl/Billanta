import { getTranslations } from 'next-intl/server';
import { FaqList, faqLd } from '@/components/segment-page';
import { jsonLd } from '@/lib/seo';

export type FaqEntry = { q: string; a: string };
type Values = Record<string, string | number>;

/**
 * The questions of `calculatorFaq.<group>` in message order, formatted with
 * `values`. Figures that change by year come in as values from the same
 * constants the calculator uses, so the answer and the widget never
 * disagree. `keep` drops entries the page has no data for (a year missing
 * from a table): an answer with a hole in it is left out, not padded.
 */
export async function toolFaq(group: string, values: Values = {}, keep?: (id: string) => boolean): Promise<FaqEntry[]> {
  const t = await getTranslations('calculatorFaq');
  if (!t.has(group)) return [];
  const ids = Object.keys(t.raw(group) as Record<string, unknown>).filter((id) => !keep || keep(id));
  return ids.map((id) => ({ q: t(`${group}.${id}.q`, values), a: t(`${group}.${id}.a`, values) }));
}

/**
 * The visible FAQ and its FAQPage data, from one array, so the markup holds
 * exactly the questions the page shows. The answers sit in <details>, which
 * is still content in the HTML (collapsed is not hidden). FAQPage draws no
 * rich result for a site like this one; it is here as a plain, quotable
 * question-and-answer form for search and AI assistants.
 */
export async function ToolFaq({ faq }: { faq: FaqEntry[] }) {
  if (faq.length === 0) return null;
  const t = await getTranslations('calculatorFaq');
  return (
    <div className="max-w-3xl">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(faqLd(faq))} />
      <FaqList title={t('title')} faq={faq} />
    </div>
  );
}
