import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { DemoCta } from '@/components/demo/demo-cta';
import { FeaturePageBody } from '@/components/feature-country';
import { copyFor, featureCopies, featureUnavailable } from '@/lib/feature-copy';
import { marketingCountryFacts } from '@/lib/marketing-facts';
import { FEATURE_LINKS, FEATURE_PAGES, featureDemo, getFeaturePage, relatedFeaturePages, type FeatureLink } from '@/lib/feature-pages';
import { getCalculator, getGuide, getReminder, getTemplate, isPublishedIn } from '@/lib/public-tools';
import { jsonLd, publicPageMetadata } from '@/lib/seo';
import { SITE_NAME, SITE_URL } from '@/lib/site';
import { buttonClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';

/**
 * One landing page per real feature (see `lib/feature-pages.ts`). Unlike
 * `/invoicing`, every page here has its own copy: what it does, the steps,
 * for some pages a longer write-up (`details`), and an FAQ mirrored 1:1 in FAQPage structured data (both read the same
 * message keys, so the markup always describes visible text).
 */
type Params = { locale: string; slug: string };
type ResolvedLink = { href: string; label: string };

/**
 * A hand-picked link as href + label, or null when the target is unknown or
 * not published in this locale (a CZ-only calculator linked from an sk page
 * would land on its noindex notice).
 */
async function resolveLink(link: FeatureLink, locale: string): Promise<ResolvedLink | null> {
  switch (link.kind) {
    case 'feature': {
      const feature = getFeaturePage(link.slug);
      if (!feature) return null;
      const t = await getTranslations({ locale, namespace: 'featurePages' });
      return { href: `/features/${feature.slug}`, label: t(`items.${feature.key}.name`) };
    }
    case 'calculator': {
      const c = getCalculator(link.slug);
      if (!c || !isPublishedIn(c, locale)) return null;
      const t = await getTranslations({ locale, namespace: 'tools' });
      return { href: `/calculators/${c.slug}`, label: t(`calculators.items.${c.key}.name`) };
    }
    case 'guide': {
      const g = getGuide(link.slug);
      if (!g || !isPublishedIn(g, locale)) return null;
      const t = await getTranslations({ locale, namespace: 'tools' });
      return { href: `/guides/${g.slug}`, label: t(`guides.items.${g.key}.name`) };
    }
    case 'template': {
      const x = getTemplate(link.slug);
      if (!x || !isPublishedIn(x, locale)) return null;
      const t = await getTranslations({ locale, namespace: 'invoiceTemplates' });
      return { href: `/invoice-templates/${x.slug}`, label: t(`items.${x.key}.name`) };
    }
    case 'reminder': {
      const x = getReminder(link.slug);
      if (!x || !isPublishedIn(x, locale)) return null;
      const t = await getTranslations({ locale, namespace: 'paymentReminders' });
      return { href: `/payment-reminder-templates/${x.slug}`, label: t(`items.${x.key}.name`) };
    }
  }
}

export function generateStaticParams() {
  return FEATURE_PAGES.map((f) => ({ slug: f.slug }));
}

// No `dynamicParams = false`: with the memory cacheHandler a cold cache made Next
// answer every prerendered slug with a cached 404. Unknown slugs hit notFound() below.

// The voice copy follows CHAT_BOTS_LIVE, a run-time value the image is built without.
export const revalidate = 3600;

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale, slug } = await params;
  const feature = getFeaturePage(slug);
  if (!feature) return {};
  // The title and snippet of the copy the page renders for the locale's default country.
  const { defaultCountry, facts } = marketingCountryFacts(locale);
  const { copy } = copyFor(await featureCopies(locale, feature.key), feature.key, defaultCountry, facts);
  return publicPageMetadata({ locale, path: `/features/${slug}`, title: copy.title, description: copy.description });
}

export default async function FeaturePage({ params }: { params: Promise<Params> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const feature = getFeaturePage(slug);
  if (!feature) notFound();

  const t = await getTranslations('featurePages');
  const tScope = await getTranslations('marketing.features');
  const url = `${SITE_URL}/${locale}/features/${slug}`;
  const demo = featureDemo(feature.key);
  // Only some pages have a longer write-up and hand-picked links; the rest keep the short layout.
  const curated = FEATURE_LINKS[feature.key];
  const links: ResolvedLink[] = curated
    ? (await Promise.all(curated.map((l) => resolveLink(l, locale)))).filter((l): l is ResolvedLink => l !== null)
    : relatedFeaturePages(slug).map((r) => ({ href: `/features/${r.slug}`, label: t(`items.${r.key}.name`) }));
  const linksTitle = t(curated ? 'linksTitle' : 'relatedTitle');
  // Every copy the page can show (Czech/Slovak, international, per QR scheme); the browser picks the
  // visitor's country's. The server renders the locale's default country, and the markup below quotes
  // that same copy, so the FAQPage entries are the questions on the page.
  const { defaultCountry, facts } = marketingCountryFacts(locale);
  const copies = await featureCopies(locale, feature.key);
  const { copy } = copyFor(copies, feature.key, defaultCountry, facts);
  const unavailable = await featureUnavailable(locale, feature.key);
  // Slovak invoices print PAY by square, not the SPAYD code this page is about.
  const countryNotes = feature.key === 'qr' ? { SK: tScope('qr.sk') } : undefined;

  const structuredData = [
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: SITE_NAME, item: `${SITE_URL}/${locale}` },
        { '@type': 'ListItem', position: 2, name: t('breadcrumb'), item: `${SITE_URL}/${locale}/features` },
        { '@type': 'ListItem', position: 3, name: copy.name, item: url }
      ]
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: copy.faq.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } }))
    }
  ];

  return (
    <section className="container py-12 sm:py-16">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(structuredData)} />
      <FeaturePageBody
        featureKey={feature.key}
        facts={facts}
        defaultCountry={defaultCountry}
        copies={copies}
        labels={{ breadcrumb: t('breadcrumb'), pointsTitle: t('pointsTitle'), stepsTitle: t('stepsTitle'), faqTitle: t('faqTitle') }}
        unavailable={unavailable}
        countryNotes={countryNotes}
        middle={
          <>
            <div className="mt-10">
              <Link href="/signup" className={cn(buttonClass.primary, 'w-full px-6 py-3 sm:w-auto')}>
                {t('cta')}
              </Link>
              <p className="mt-2 text-sm text-muted-foreground">{t('ctaNote')}</p>
            </div>
            {demo && <DemoCta view={demo.view} feature={copy.name} className="mt-6 max-w-3xl" />}
          </>
        }
      />

      <nav aria-label={linksTitle} className="mt-12 border-t border-border pt-8">
        <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{linksTitle}</h2>
        <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
          {links.map((l) => (
            <li key={l.href}>
              <Link href={l.href} className="text-sm font-medium underline-offset-4 hover:text-primary hover:underline">
                {l.label}
              </Link>
            </li>
          ))}
          <li>
            <Link href="/features" className="text-sm font-medium text-primary hover:underline">
              {t('allFeatures')} →
            </Link>
          </li>
        </ul>
      </nav>
    </section>
  );
}
