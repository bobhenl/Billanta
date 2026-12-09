import { getLocale, getTranslations } from 'next-intl/server';
import { ToolTabsRow } from '@/components/public-tools/tool-tabs-row';
import { sectionTabs } from '@/lib/market-hubs';

/**
 * Tab row at the top of the calculators (and guides) hub and every page in
 * it. Each tab is a plain link to its own URL: the pages stay separate,
 * indexable documents, this only makes hopping between them one tap.
 * Only pages published in this language are listed, and the row is not
 * drawn when there is just one, since a single tab switches nothing.
 *
 * The row follows the visitor's country (ToolTabsRow, lib/market-hubs.ts):
 * abroad it leads with the pages about their own country and leaves the
 * Czech and Slovak ones out, which the hub still lists further down.
 */
export async function ToolTabs({ kind, current }: { kind: 'calculators' | 'guides'; current?: string }) {
  const t = await getTranslations('tools');
  const locale = await getLocale();
  const tabs = sectionTabs(kind, locale).map((tab) => {
    const k = `${kind}.items.${tab.key}` as const;
    // nameAbroad: the same tool named without the Czech and Slovak terms (company lookup "by IČO").
    return { ...tab, label: tab.slug ? t(`${k}.name`) : t('common.overview'), abroadLabel: tab.slug && t.has(`${k}.nameAbroad`) ? t(`${k}.nameAbroad`) : undefined };
  });
  if (tabs.length < 3) return null;
  return <ToolTabsRow kind={kind} label={t(`menu.${kind}`)} tabs={tabs} current={current ?? null} />;
}
