import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { ChipRow, chipClass } from '@/components/chip-row';
import { ByVisitorMarket, CountryResourcesBox, HomeMarketSection } from '@/components/country-resources';
import { SignupCta } from '@/components/public-tools/parts';
import { FaqList, faqLd } from '@/components/segment-page';
import { glossaryTermsFor, type GlossaryMarket } from '@/lib/glossary';
import { GLOSSARY_LOCALES, glossaryText } from '@/lib/glossary-content';
import { breadcrumbLd, jsonLd, publicPageMetadata } from '@/lib/seo';
import { SITE_NAME, SITE_URL } from '@/lib/site';

/**
 * Hub of the glossary (see lib/glossary.ts). cs lists the shared and the
 * Czech terms, sk the shared and the Slovak ones, en all of them. The list
 * is mirrored in DefinedTermSet markup.
 *
 * Every term is Czech or Slovak law, so a visitor from another country gets
 * a neutral heading, the pages about their own country, and the terms folded
 * into a labelled section (components/country-resources.tsx). The server
 * HTML stays the Czech / Slovak view.
 *
 * The FAQ asks about a few core terms and answers each with that term's own
 * definition, so it says nothing the term page doesn't. A term without text
 * in this language is left out.
 */
type Params = { locale: string };

/** The terms the FAQ asks about; the questions are glossaryPages.faq.terms.<slug>. */
const FAQ_TERMS = ['vat-payer', 'reverse-charge', 'credit-note', 'e-invoice'] as const;

const GROUPS: { market: GlossaryMarket; key: 'groupBoth' | 'groupCz' | 'groupSk' }[] = [
  { market: 'both', key: 'groupBoth' },
  { market: 'cz', key: 'groupCz' },
  { market: 'sk', key: 'groupSk' }
];

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'glossaryPages' });
  return publicPageMetadata({ locale, path: '/glossary', title: t('indexTitle'), description: t('indexDescription'), locales: GLOSSARY_LOCALES });
}

export default async function GlossaryHub({ params }: { params: Promise<Params> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('glossaryPages');
  const terms = glossaryTermsFor(locale).flatMap((term) => {
    const text = glossaryText(locale, term.slug);
    return text ? [{ term, text }] : [];
  });
  const byName = (a: (typeof terms)[number], b: (typeof terms)[number]) => a.text.term.localeCompare(b.text.term, locale);
  const groups = GROUPS.map((g) => ({ ...g, items: terms.filter((x) => x.term.market === g.market).sort(byName) })).filter((g) => g.items.length > 0);
  const hubUrl = `${SITE_URL}/${locale}/glossary`;
  const faq = FAQ_TERMS.flatMap((slug) => {
    const text = terms.find((x) => x.term.slug === slug)?.text;
    return text ? [{ q: t(`faq.terms.${slug}`), a: text.definition }] : [];
  });

  const structuredData = [
    breadcrumbLd(locale, [
      [SITE_NAME, '/'],
      [t('breadcrumb'), '/glossary']
    ]),
    {
      '@context': 'https://schema.org',
      '@type': 'DefinedTermSet',
      '@id': hubUrl,
      name: t('indexTitle'),
      description: t('indexDescription'),
      url: hubUrl,
      inLanguage: locale,
      hasDefinedTerm: terms.map(({ term, text }) => ({
        '@type': 'DefinedTerm',
        name: text.term,
        description: text.definition,
        url: `${hubUrl}/${term.slug}`
      }))
    },
    // Exactly the entries of the FaqList below.
    ...(faq.length ? [faqLd(faq)] : [])
  ];

  return (
    <section className="container py-12 sm:py-16">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(structuredData)} />
      <ByVisitorMarket
        home={
          <>
            <h1 className="max-w-3xl text-3xl font-extrabold tracking-tight sm:text-4xl">{t('indexTitle')}</h1>
            <p className="mt-3 max-w-2xl text-muted-foreground sm:text-lg">{t('indexLead')}</p>
          </>
        }
        abroad={
          <>
            <h1 className="max-w-3xl text-3xl font-extrabold tracking-tight sm:text-4xl">{t('abroad.title')}</h1>
            <p className="mt-3 max-w-2xl text-muted-foreground sm:text-lg">{t('abroad.lead')}</p>
          </>
        }
      />
      <CountryResourcesBox className="mt-8" />

      <HomeMarketSection label={t('abroad.section')} count={terms.length}>
        {/* With more than one group the page is long: jump straight to the market you invoice in. */}
        {groups.length > 1 ? (
          <ChipRow label={t('indexTitle')} className="mt-6">
            {groups.map((g) => (
              <li key={g.market}>
                <a href={`#${g.market}`} className={chipClass}>
                  {t(g.key)}
                  <span className="text-xs text-muted-foreground">{g.items.length}</span>
                </a>
              </li>
            ))}
          </ChipRow>
        ) : null}

        {groups.map((g) => (
          <div key={g.market} id={g.market} className="mt-10 scroll-mt-24">
            {groups.length > 1 ? <h2 className="text-xl font-bold tracking-tight">{t(g.key)}</h2> : null}
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {g.items.map(({ term, text }) => (
                <li key={term.slug}>
                  <Link
                    href={`/glossary/${term.slug}`}
                    className="group flex h-full flex-col rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/40"
                  >
                    <span className="font-bold group-hover:text-primary">{text.term}</span>
                    <span className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-muted-foreground">{text.definition}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {faq.length > 0 && <FaqList title={t('faqTitle')} faq={faq} />}
      </HomeMarketSection>

      <div className="mt-12">
        <SignupCta />
      </div>
    </section>
  );
}
