import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Check } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { DemoCta } from '@/components/demo/demo-cta';
import { FeatureCountryNote } from '@/components/marketing-country-scope';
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
type Faq = { q: string; a: string };
type Detail = { title: string; text: string[] };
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

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale, slug } = await params;
  const feature = getFeaturePage(slug);
  if (!feature) return {};
  const t = await getTranslations({ locale, namespace: 'featurePages' });
  return publicPageMetadata({
    locale,
    path: `/features/${slug}`,
    title: t(`items.${feature.key}.title`),
    description: t(`items.${feature.key}.description`)
  });
}

export default async function FeaturePage({ params }: { params: Promise<Params> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const feature = getFeaturePage(slug);
  if (!feature) notFound();

  const t = await getTranslations('featurePages');
  const k = `items.${feature.key}` as const;
  const points = t.raw(`${k}.points`) as string[];
  const steps = t.raw(`${k}.steps`) as string[];
  const faq = t.raw(`${k}.faq`) as Faq[];
  const url = `${SITE_URL}/${locale}/features/${slug}`;
  const demo = featureDemo(feature.key);
  // Only some pages have a longer write-up and hand-picked links; the rest keep the short layout.
  const details = t.has(`${k}.details`) ? (t.raw(`${k}.details`) as Detail[]) : [];
  const curated = FEATURE_LINKS[feature.key];
  const links: ResolvedLink[] = curated
    ? (await Promise.all(curated.map((l) => resolveLink(l, locale)))).filter((l): l is ResolvedLink => l !== null)
    : relatedFeaturePages(slug).map((r) => ({ href: `/features/${r.slug}`, label: t(`items.${r.key}.name`) }));
  const linksTitle = t(curated ? 'linksTitle' : 'relatedTitle');
  const { defaultCountry, facts } = marketingCountryFacts(locale);

  const structuredData = [
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: SITE_NAME, item: `${SITE_URL}/${locale}` },
        { '@type': 'ListItem', position: 2, name: t('breadcrumb'), item: `${SITE_URL}/${locale}/features` },
        { '@type': 'ListItem', position: 3, name: t(`${k}.name`), item: url }
      ]
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faq.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } }))
    }
  ];

  return (
    <section className="container py-12 sm:py-16">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(structuredData)} />
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link href="/features" className="hover:text-foreground">
          {t('breadcrumb')}
        </Link>
        <span className="mx-2">/</span>
        <span className="text-foreground">{t(`${k}.name`)}</span>
      </nav>

      <div className="mt-4">
        <h1 className="max-w-3xl text-3xl font-extrabold tracking-tight sm:text-4xl">{t(`${k}.title`)}</h1>
        <p className="mt-3 max-w-2xl text-muted-foreground sm:text-lg">{t(`${k}.lead`)}</p>
        <FeatureCountryNote feature={feature.key} facts={facts} defaultCountry={defaultCountry} className="mt-4 max-w-2xl" />
      </div>

      <div className="mt-10 grid gap-8 lg:grid-cols-2">
        <div>
          <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('pointsTitle')}</h2>
          <ul className="mt-4 space-y-3">
            {points.map((p) => (
              <li key={p} className="flex gap-3 text-sm leading-relaxed">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                {p}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('stepsTitle')}</h2>
          <ol className="mt-4 space-y-3">
            {steps.map((s, i) => (
              <li key={s} className="flex gap-3 text-sm leading-relaxed">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
                  {i + 1}
                </span>
                {s}
              </li>
            ))}
          </ol>
        </div>
      </div>

      {details.length > 0 && (
        <div className="mt-12 max-w-3xl space-y-8">
          {details.map((d) => (
            <div key={d.title}>
              <h2 className="text-xl font-bold tracking-tight">{d.title}</h2>
              {d.text.map((p) => (
                <p key={p} className="mt-3 leading-relaxed text-muted-foreground">
                  {p}
                </p>
              ))}
            </div>
          ))}
        </div>
      )}

      <div className="mt-10">
        <Link href="/signup" className={cn(buttonClass.primary, 'w-full px-6 py-3 sm:w-auto')}>
          {t('cta')}
        </Link>
        <p className="mt-2 text-sm text-muted-foreground">{t('ctaNote')}</p>
      </div>
      {demo && <DemoCta view={demo.view} feature={t(`${k}.name`)} className="mt-6 max-w-3xl" />}

      <div className="mt-14 max-w-3xl border-t border-border pt-8">
        <h2 className="text-xl font-bold tracking-tight">{t('faqTitle')}</h2>
        <dl className="mt-4 divide-y divide-border">
          {faq.map(({ q, a }) => (
            <div key={q} className="py-4">
              <dt className="font-medium">{q}</dt>
              <dd className="mt-1 text-sm leading-relaxed text-muted-foreground">{a}</dd>
            </div>
          ))}
        </dl>
      </div>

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
