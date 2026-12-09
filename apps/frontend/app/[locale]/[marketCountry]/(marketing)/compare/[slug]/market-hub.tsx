import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ClosingCta } from '@/components/audience-page';
import { MarketBrandChips, MarketFootnotes, MarketTable } from '@/components/market-comparison';
import { Link } from '@/i18n/navigation';
import { countryName } from '@/lib/competitor-markets/pages';
import { marketIndexLocales, marketSlug } from '@/lib/competitor-markets/select';
import type { CompetitorMarket } from '@/lib/competitor-markets/types';
import { jsonLd, publicPageMetadata, webPageLd } from '@/lib/seo';

/**
 * /compare/<cc>: Billanta next to one country's invoicing apps
 * (lib/competitor-markets/<cc>.ts). The same table /compare shows a visitor
 * from that country, rendered on the server so it can be indexed.
 *
 * Indexed only in the locales its text is written in (marketIndexLocales:
 * English, plus the country's own language when the file has it all);
 * every other locale is a noindex copy outside hreflang and the sitemap.
 */
export async function marketHubMetadata(market: CompetitorMarket, locale: string): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: 'comparePage.market' });
  const country = countryName(market.country, locale);
  return publicPageMetadata({
    locale,
    path: `/compare/${marketSlug(market.country)}`,
    locales: marketIndexLocales(market),
    title: t('seoTitle', { country }),
    description: t('lead', { country })
  });
}

export async function MarketHub({ market, locale }: { market: CompetitorMarket; locale: string }) {
  const t = await getTranslations('comparePage');
  const country = countryName(market.country, locale);
  const path = `/compare/${marketSlug(market.country)}`;
  const title = t('market.title', { country });
  const lead = t('market.lead', { country });

  return (
    <section className="container py-12 sm:py-16">
      {/* No BreadcrumbList: the trail is two rungs (Compare > country), which a result draws as the domain alone. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(webPageLd(locale, path, 'WebPage', title, lead))} />
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link href="/compare" className="hover:text-foreground">
          {t('title')}
        </Link>
        <span className="mx-2">/</span>
        <span className="text-foreground">{country}</span>
      </nav>
      <div className="mt-4 max-w-2xl">
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{title}</h1>
        <p className="mt-3 text-muted-foreground sm:text-lg">{lead}</p>
      </div>
      <MarketBrandChips market={market} className="mt-5" />
      <MarketTable market={market} caption={title} className="mt-8" />
      <MarketFootnotes market={market} />
      <ClosingCta
        title={t('switchTitle')}
        body={t('switchBody')}
        primary={{ href: '/signup', label: t('signupCta') }}
        secondary={{ href: '/pricing', label: t('pricingCta') }}
      />
    </section>
  );
}
