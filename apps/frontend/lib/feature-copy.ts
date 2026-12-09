import { getTranslations } from 'next-intl/server';
import type { FeatureCopy, FeatureUnavailable } from '@/components/feature-country';
import { FEATURE_PAGES, getFeaturePage } from './feature-pages';
import { FEATURE_INSTEAD, featureVariant, fillExample, type FeatureVariant } from './marketing-copy';
import type { MarketingCountryFacts } from './marketing-facts';

/**
 * Server-only. Every copy of a feature page: the Czech/Slovak one in
 * `featurePages.items.<key>` and the overlays in `featureCountry.items.<key>`,
 * where a field an overlay leaves out keeps the home text. Scalars go
 * through `t()` like the page always did; lists are read raw. An overlay
 * may hold `{example}`, which stays in place here and is filled per country
 * (fillExample) where the copy is shown.
 */
const KEEP_EXAMPLE = { example: '{example}' };
const SCALARS = ['name', 'title', 'description', 'lead'] as const;
const LISTS = ['points', 'steps', 'faq', 'details'] as const;

export async function featureCopies(locale: string, key: string): Promise<Partial<Record<FeatureVariant, FeatureCopy>>> {
  const t = await getTranslations({ locale, namespace: 'featurePages' });
  const tc = await getTranslations({ locale, namespace: 'featureCountry' });
  const k = `items.${key}`;
  const home: FeatureCopy = {
    name: t(`${k}.name`),
    title: t(`${k}.title`),
    description: t(`${k}.description`),
    lead: t(`${k}.lead`),
    points: t.raw(`${k}.points`) as string[],
    steps: t.raw(`${k}.steps`) as string[],
    faq: t.raw(`${k}.faq`) as FeatureCopy['faq'],
    details: t.has(`${k}.details`) ? (t.raw(`${k}.details`) as FeatureCopy['details']) : []
  };
  const copies: Partial<Record<FeatureVariant, FeatureCopy>> = { home };
  if (!tc.has(k)) return copies;
  for (const variant of Object.keys(tc.raw(k) as object) as FeatureVariant[]) {
    const v = `${k}.${variant}`;
    const copy = { ...home };
    for (const field of SCALARS) if (tc.has(`${v}.${field}`)) copy[field] = tc(`${v}.${field}`, KEEP_EXAMPLE);
    for (const field of LISTS) if (tc.has(`${v}.${field}`)) (copy as Record<string, unknown>)[field] = tc.raw(`${v}.${field}`);
    copies[variant] = copy;
  }
  return copies;
}

/** The copy a country reads: its variant, or the home copy where it has none or does not get the feature. */
export function copyFor(
  copies: Partial<Record<FeatureVariant, FeatureCopy>>,
  key: string,
  country: string,
  facts: Record<string, MarketingCountryFacts>
): { copy: FeatureCopy; available: boolean } {
  const f = facts[country];
  const variant = f ? featureVariant(key, country, f) : 'home';
  const copy = (variant && copies[variant]) || copies.home!;
  return { copy: f ? fillExample(copy, f.labelPair) : copy, available: variant !== null };
}

/** The note and link a country without the feature gets, or undefined for features offered everywhere. */
export async function featureUnavailable(locale: string, key: string): Promise<FeatureUnavailable | undefined> {
  const insteadSlug = FEATURE_INSTEAD[key];
  const instead = insteadSlug ? getFeaturePage(insteadSlug) : undefined;
  if (!instead) return undefined;
  const tc = await getTranslations({ locale, namespace: 'featureCountry' });
  const copies = await featureCopies(locale, instead.key);
  return {
    text: tc.raw(`unavailable.${key}.text`) as string,
    textForm: tc.has(`unavailable.${key}.textForm`) ? (tc.raw(`unavailable.${key}.textForm`) as string) : undefined,
    // The page a country is sent to is one it gets, so it is named the way that country reads it.
    link: { href: `/features/${instead.slug}`, label: (copies.intl ?? copies.home)!.name }
  };
}

/** Name and description of every card on /features, per copy. */
export async function featureCards(locale: string) {
  return Promise.all(
    FEATURE_PAGES.map(async ({ slug, key }) => {
      const copies = await featureCopies(locale, key);
      const short = Object.fromEntries(
        Object.entries(copies).map(([variant, c]) => [variant, { name: c.name, description: c.description }])
      ) as Partial<Record<FeatureVariant, { name: string; description: string }>>;
      return { slug, key, copies: short };
    })
  );
}
