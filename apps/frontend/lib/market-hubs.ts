import { CALCULATORS, GUIDES, isPublishedIn, type Calculator, type Guide } from './public-tools';
import { CALCULATOR_SCOPE, GUIDE_SCOPE, isHomeMarket, isHomeMarketResource } from './resource-scope';

/**
 * What the hubs and section navs list for a visitor of a given country.
 * Pure, so the client components and the tests share one rule.
 *
 * A Czech or Slovak visitor (and `null`, outside the public pages) gets every
 * item in the order it was always in. Anyone else gets the items that work
 * for a business anywhere as the primary list, and the Czech and Slovak ones
 * separately: a hub folds those into a collapsed "Rules in other countries"
 * section at the bottom (kept in the DOM, so those pages keep their internal
 * links), a tab row or menu leaves them out.
 */
export function splitByMarket<T>(items: readonly T[], isHomeMarketItem: (item: T) => boolean, country: string | null): { primary: T[]; other: T[] } {
  if (!country || isHomeMarket(country)) return { primary: [...items], other: [] };
  return { primary: items.filter((i) => !isHomeMarketItem(i)), other: items.filter(isHomeMarketItem) };
}

export const guideIsHomeMarket = (g: Pick<Guide, 'slug'>) => isHomeMarketResource(GUIDE_SCOPE, g.slug);
export const calculatorIsHomeMarket = (c: Pick<Calculator, 'slug'>) => isHomeMarketResource(CALCULATOR_SCOPE, c.slug);

/** The guides hub: the guides published in `locale`, split for the visitor. */
export function guidesForVisitor(locale: string, country: string | null): { primary: Guide[]; other: Guide[] } {
  return splitByMarket(
    GUIDES.filter((g) => isPublishedIn(g, locale)),
    guideIsHomeMarket,
    country
  );
}

/**
 * The calculators hub: the ones published in `locale`, then the Czech-only
 * ones linked to their Czech page, split for the visitor.
 */
export function calculatorsForVisitor(locale: string, country: string | null): { primary: Calculator[]; other: Calculator[] } {
  const own = CALCULATORS.filter((c) => isPublishedIn(c, locale));
  const czech = CALCULATORS.filter((c) => !isPublishedIn(c, locale));
  return splitByMarket([...own, ...czech], calculatorIsHomeMarket, country);
}

export interface SectionTab {
  href: string;
  /** The slug of the page, null for the overview. */
  slug: string | null;
  /** Whether the page is about Czech or Slovak rules. */
  homeMarket: boolean;
}

/**
 * The tab row of the calculators or guides section (ToolTabs). Abroad it is
 * the overview, the visitor's own country's pages in this section (`own`,
 * from the country links) and the pages for anywhere; the Czech and Slovak
 * pages are left out, except the one at `currentHref`, so the row still
 * shows where a visitor who went looking for it is.
 */
export function sectionTabsFor<T extends SectionTab>(tabs: readonly T[], own: readonly T[], country: string | null, currentHref: string): T[] {
  if (!country || isHomeMarket(country)) return [...tabs];
  const [overview, ...rest] = tabs;
  const kept = rest.filter((t) => !t.homeMarket || t.href === currentHref);
  const ownNew = own.filter((o) => !rest.some((t) => t.href === o.href));
  return [...(overview ? [overview] : []), ...ownNew, ...kept];
}

/** Section tabs for `kind`, as data for the client row: every page published in `locale`. */
export function sectionTabs(kind: 'calculators' | 'guides', locale: string): (SectionTab & { key: string })[] {
  const tools: readonly (Calculator | Guide)[] = kind === 'calculators' ? CALCULATORS : GUIDES;
  const scope = kind === 'calculators' ? CALCULATOR_SCOPE : GUIDE_SCOPE;
  return [
    { href: `/${kind}`, slug: null, homeMarket: false, key: '' },
    ...tools.filter((x) => isPublishedIn(x, locale)).map((x) => ({ href: `/${kind}/${x.slug}`, slug: x.slug, homeMarket: isHomeMarketResource(scope, x.slug), key: x.key }))
  ];
}

/**
 * The "Related" links under a calculator or guide (RelatedTools): the other
 * pages published in `locale`, without `current`. Abroad only the ones for a
 * business anywhere; the visitor's own country's pages come from the country
 * box above the list, and the Czech and Slovak ones stay on the hubs.
 */
export function relatedTools(locale: string, current: string, abroad: boolean): { calculators: Calculator[]; guides: Guide[] } {
  const calculators = CALCULATORS.filter((c) => c.slug !== current && isPublishedIn(c, locale));
  const guides = GUIDES.filter((g) => g.slug !== current && isPublishedIn(g, locale));
  if (!abroad) return { calculators, guides };
  return { calculators: calculators.filter((c) => !calculatorIsHomeMarket(c)), guides: guides.filter((g) => !guideIsHomeMarket(g)) };
}
