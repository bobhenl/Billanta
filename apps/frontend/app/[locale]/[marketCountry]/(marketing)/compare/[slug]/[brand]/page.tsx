import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Check } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { AudienceActions } from '@/components/audience-page';
import { MarketFootnotes, MarketTable } from '@/components/market-comparison';
import { Link } from '@/i18n/navigation';
import { countryName, marketForSlug, textFor } from '@/lib/competitor-markets/pages';
import { marketBrandPages, marketIndexLocales, marketSlug } from '@/lib/competitor-markets/select';
import type { CompetitorMarket, MarketBrand } from '@/lib/competitor-markets/types';
import { breadcrumbLd, jsonLd, publicPageMetadata, webPageLd } from '@/lib/seo';

/**
 * /compare/<cc>/<brand>: Billanta next to one app of another country's
 * market (lib/competitor-markets/<cc>.ts). Same structure as the CZ/SK
 * /compare/<brand> pages: lead, who each app suits, the brand's column of
 * the market table, how to switch. Only for a market with at least two
 * competitors (marketBrandPages); indexed like /compare/<cc>.
 */
type Params = { locale: string; slug: string; brand: string };

async function resolve(slug: string, key: string): Promise<{ market: CompetitorMarket; brand: MarketBrand } | null> {
  const market = await marketForSlug(slug);
  const brand = market && marketBrandPages(market).find((b) => b.key === key);
  return market && brand ? { market, brand } : null;
}

// Every market page exists in every locale; the parent gives CZ/SK brand slugs too, which have no children.
export async function generateStaticParams({ params }: { params: { locale: string; slug: string } }) {
  const market = await marketForSlug(params.slug);
  return market ? marketBrandPages(market).map((b) => ({ brand: b.key })) : [];
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale, slug, brand: key } = await params;
  const found = await resolve(slug, key);
  if (!found) return {};
  const { market, brand } = found;
  const t = await getTranslations({ locale, namespace: 'comparePage.market' });
  return publicPageMetadata({
    locale,
    path: `/compare/${marketSlug(market.country)}/${brand.key}`,
    locales: marketIndexLocales(market),
    title: t('brandSeoTitle', { brand: brand.name, country: countryName(market.country, locale) }),
    description: textFor(market, locale)(brand.page.lead)
  });
}

export default async function MarketBrandPage({ params }: { params: Promise<Params> }) {
  const { locale, slug, brand: key } = await params;
  const found = await resolve(slug, key);
  if (!found) notFound();
  const { market, brand } = found;

  const t = await getTranslations('comparePage');
  const text = textFor(market, locale);
  const country = countryName(market.country, locale);
  const hub = `/compare/${marketSlug(market.country)}`;
  const path = `${hub}/${brand.key}`;
  const title = t('market.brandTitle', { brand: brand.name, country });
  const lead = text(brand.page.lead);
  const others = marketBrandPages(market).filter((b) => b.key !== brand.key);

  return (
    <section className="container py-12 sm:py-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLd([
          webPageLd(locale, path, 'WebPage', title, lead),
          // The same three rungs as the visible trail below, from the same strings.
          breadcrumbLd(locale, [
            [t('title'), '/compare'],
            [country, hub],
            [brand.name, path]
          ])
        ])}
      />
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link href="/compare" className="hover:text-foreground">
          {t('title')}
        </Link>
        <span className="mx-2">/</span>
        <Link href={hub} className="hover:text-foreground">
          {country}
        </Link>
        <span className="mx-2">/</span>
        <span className="text-foreground">{brand.name}</span>
      </nav>

      <div className="mt-4 max-w-2xl">
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{title}</h1>
        <p className="mt-3 text-muted-foreground sm:text-lg">{lead}</p>
      </div>

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-5">
          <h2 className="font-bold">{t('brand.suitsUsTitle')}</h2>
          <ul className="mt-3 space-y-2">
            {brand.page.suitsUs.map((s) => (
              <li key={s.en} className="flex gap-2 text-sm leading-relaxed">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                {text(s)}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-xl border border-border bg-card p-5">
          <h2 className="font-bold">{t('brand.suitsThemTitle', { brand: brand.name })}</h2>
          <ul className="mt-3 space-y-2">
            {brand.page.suitsThem.map((s) => (
              <li key={s.en} className="flex gap-2 text-sm leading-relaxed">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                {text(s)}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <h2 className="mt-12 text-2xl font-extrabold tracking-tight">{t('brand.tableTitle', { brand: brand.name })}</h2>
      <MarketTable market={market} only={[brand.key]} caption={title} className="mt-4" />
      <MarketFootnotes market={market} only={[brand.key]} />

      <div className="mt-12 rounded-2xl border border-primary/30 bg-primary/5 p-5 sm:p-8">
        <h2 className="text-xl font-bold tracking-tight">{t('market.switchTitle', { brand: brand.name })}</h2>
        <ol className="mt-4 space-y-3">
          {brand.page.switchSteps.map((s, i) => (
            <li key={s.en} className="flex gap-3 text-sm leading-relaxed">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
                {i + 1}
              </span>
              {text(s)}
            </li>
          ))}
        </ol>
        <AudienceActions
          className="mt-5"
          primary={{ href: '/signup', label: t('signupCta') }}
          secondary={{ href: '/features/switch-from-another-app', label: t('brand.importCta') }}
        />
      </div>

      <nav aria-label={t('brand.othersTitle')} className="mt-12 border-t border-border pt-8">
        <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('brand.othersTitle')}</h2>
        <ul className="mt-4 grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
          {others.map((b) => (
            <li key={b.key}>
              <Link href={`${hub}/${b.key}`} className="text-sm font-medium hover:text-primary hover:underline">
                {t('brand.versus', { brand: b.name })}
              </Link>
            </li>
          ))}
          <li>
            <Link href={hub} className="text-sm font-semibold text-primary hover:underline">
              {t('market.fullLink', { country })} →
            </Link>
          </li>
        </ul>
      </nav>
    </section>
  );
}
