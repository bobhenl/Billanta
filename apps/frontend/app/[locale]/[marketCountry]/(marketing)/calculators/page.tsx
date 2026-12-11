import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { ByVisitorMarket, CountryResourcesBox, MarketSplitList } from '@/components/country-resources';
import { ToolTabs } from '@/components/public-tools/tool-tabs';
import { SignupCta } from '@/components/public-tools/parts';
import { CALCULATORS, GUIDES, isPublishedIn } from '@/lib/public-tools';
import { calculatorIsHomeMarket, calculatorsForVisitor, guideIsHomeMarket } from '@/lib/market-hubs';
import { jsonLd, publicPageMetadata } from '@/lib/seo';
import { SITE_URL } from '@/lib/site';
import { CountryToolsSection } from '@/components/public-tools/country-tools-section';
import { ToolFaq, toolFaq } from '@/components/public-tools/tool-faq';

/**
 * Hub of the public calculators. Indexed in every language: the Slovak copy
 * lists the VAT, minimums and ČNB calculators as its own and the Czech-only
 * ones (OSVČ, paušální daň) with a "Czech rules" tag, linking straight to
 * the Czech page instead of to the sk notice. The ItemList carries only the
 * entries that are pages of this language.
 */
type Params = { locale: string };

// The country section lists the countries switched on at run time (EXTRA_COUNTRIES).
export const revalidate = 3600;

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'tools.calculators' });
  return publicPageMetadata({ locale, path: '/calculators', title: t('indexTitle'), description: t('indexDescription') });
}

export default async function CalculatorsHub({ params }: { params: Promise<Params> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('tools');
  const own = CALCULATORS.filter((c) => isPublishedIn(c, locale));
  const guides = GUIDES.filter((g) => isPublishedIn(g, locale));
  // Every calculator in its usual order; MarketSplitList folds the Czech and Slovak ones away for a visitor from elsewhere.
  const all = calculatorsForVisitor(locale, null).primary;
  // Questions about the calculators as a whole; the same for every visitor's country, like the rest of the markup.
  const faq = await toolFaq('hub');

  const itemList = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: t('calculators.indexTitle'),
    itemListElement: own.map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: t(`calculators.items.${c.key}.name`),
      url: `${SITE_URL}/${locale}/calculators/${c.slug}`
    }))
  };

  const cardClass = 'group block h-full rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40 sm:p-5';
  // A tool for anywhere has an abroad name and description where the usual ones lean on Czech terms (nameAbroad, descriptionAbroad).
  const text = (c: (typeof CALCULATORS)[number], field: 'name' | 'description') => {
    const k = `calculators.items.${c.key}` as const;
    const home = t(`${k}.${field}`);
    return t.has(`${k}.${field}Abroad`) ? <ByVisitorMarket home={home} abroad={t(`${k}.${field}Abroad`)} /> : home;
  };
  // The Czech-only calculators that are not pages of this language link to the Czech page with a tag.
  const card = (c: (typeof CALCULATORS)[number]) => {
    const czechOnly = !isPublishedIn(c, locale);
    return (
      <Link href={`/calculators/${c.slug}`} {...(czechOnly ? { locale: 'cs', hrefLang: 'cs' } : {})} className={cardClass}>
        <span className="block font-semibold group-hover:text-primary">
          {text(c, 'name')}
          {czechOnly && <span className="text-xs font-normal text-muted-foreground"> · {t('common.czTag')}</span>}
        </span>
        <span className="mt-1 block text-sm text-muted-foreground">{text(c, 'description')}</span>
      </Link>
    );
  };
  const relatedGuides = (items: typeof guides) =>
    items.length > 0 && (
      <div className="mt-12">
        <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('common.relatedGuides')}</h2>
        <ul className="mt-4 grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((g) => (
            <li key={g.slug}>
              <Link href={`/guides/${g.slug}`} className="text-sm font-medium hover:text-primary hover:underline">
                {t(`guides.items.${g.key}.name`)}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <section className="container py-6 sm:py-12">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(itemList)} />
      <ToolTabs kind="calculators" />
      <h1 className="max-w-3xl text-2xl font-extrabold tracking-tight sm:text-4xl">{t('calculators.indexTitle')}</h1>
      <p className="mt-2 max-w-2xl text-base text-muted-foreground sm:mt-4 sm:text-lg">{t('calculators.indexLead')}</p>

      <CountryResourcesBox className="mt-6 sm:mt-10" />
      <MarketSplitList
        items={all.map((c) => ({ id: c.slug, homeMarket: calculatorIsHomeMarket(c), node: card(c) }))}
        listClassName="mt-6 grid gap-3 sm:mt-10 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3"
        foldLabel={t('calculators.abroad.section')}
      />

      <CountryToolsSection locale={locale} />

      {/* Only the guides for anywhere: a guide about one country's rules is in that country's group above. */}
      {relatedGuides(guides.filter((g) => !guideIsHomeMarket(g)))}

      <ToolFaq faq={faq} />

      <div className="mt-12">
        <SignupCta />
      </div>
    </section>
  );
}
