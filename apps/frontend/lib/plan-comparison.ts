import type { getTranslations } from 'next-intl/server';
import { DOCUMENT_LANGUAGES } from '@faktur/cz-compliance';
import { COMPARISON, COMPARISON_ADDONS } from './plans';
import type { CompareCopy } from './pricing-country';

/**
 * The plan comparison table's text, translated on the server from the
 * `pricing.compare.*` messages. /pricing and the billing page both show it;
 * the rows true for one country are picked by `comparisonGroupsFor`.
 */
export function compareCopy(t: Awaited<ReturnType<typeof getTranslations>>, locale: string): CompareCopy {
  const number = new Intl.NumberFormat(locale);
  return {
    title: t('compare.title'),
    feature: t('compare.feature'),
    yes: t('compare.yes'),
    no: t('compare.no'),
    swipe: t('compare.swipe'),
    groups: COMPARISON.map(({ group, rows }) => ({
      label: t(`compare.groups.${group}`),
      rows: rows.map(([row, cells]) => ({
        key: row,
        // {country} and {form} are filled in for the country; `standards` is composed there.
        label:
          row === 'standards' ? '' : row === 'packCalendar' || row === 'returnSummary' ? (t.raw(`compare.rows.${row}`) as string) : t(`compare.rows.${row}`, { count: DOCUMENT_LANGUAGES.length }),
        cells: cells.map((c) => (typeof c === 'number' ? number.format(c) : typeof c === 'string' ? t(`compare.cell.${c}`) : c)),
        hint: COMPARISON_ADDONS[row] ? t('compare.addonHint') : undefined
      }))
    }))
  };
}
