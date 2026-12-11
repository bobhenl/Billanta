import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { ArrowLeft, Bitcoin, ExternalLink } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { NewsletterSignup } from '@/components/newsletter-signup';
import { CountryMoreLinks } from '@/components/public-tools/country-more-links';
import { GuideSection } from '@/components/public-tools/guide-page';
import { GuideSources, RelatedTools, SignupCta } from '@/components/public-tools/parts';
import { ToolTabs } from '@/components/public-tools/tool-tabs';
import { FaqList, faqLd } from '@/components/segment-page';
import {
  CRYPTO_TAX_SLUG,
  cryptoCountryLocales,
  cryptoCountryPath,
  getCryptoCountry,
  isCryptoCountryLive,
  liveCryptoCountries,
  type CryptoCountry
} from '@/lib/crypto-tax';
import { guideArticleLd } from '@/lib/public-tool-meta';
import { breadcrumbLd, jsonLd, publicPageMetadata } from '@/lib/seo';
import { isLegacyCountry } from '@faktur/cz-compliance';
import { countryInText, countryName } from '@/lib/tool-countries';

type Params = { locale: string; country: string };

// Pack countries are switched on at run time (EXTRA_COUNTRIES): rendered on demand, refreshed daily.
export const revalidate = 86400;
export function generateStaticParams() {
  return [];
}

const SECTIONS = ['regime', 'holding', 'small', 'swaps', 'mining', 'reporting'] as const;
/**
 * The FAQ: a question per section, answered with the page's lead (regime)
 * or the section's first paragraph, word for word, so the answer is the
 * checked text and never a second version of it. Its FAQPage node holds
 * exactly these entries.
 */
const FAQ_SECTIONS = ['regime', 'holding', 'small', 'swaps', 'mining'] as const;

/**
 * Lower case is the one URL (upper case redirects); a country without a
 * checked page, or a pack country that is not live, answers 404 (the same
 * predicate as the sitemap and the hub table).
 */
function resolve(locale: string, param: string): CryptoCountry {
  const code = param.toUpperCase();
  if (!/^[A-Z]{2}$/.test(code) || !isCryptoCountryLive(code)) notFound();
  if (param !== param.toLowerCase()) permanentRedirect(`/${locale}${cryptoCountryPath(code)}`);
  return getCryptoCountry(code)!;
}

async function texts(locale: string, code: string) {
  const t = await getTranslations({ locale, namespace: 'tools.guides.items.cryptoTax' });
  const country = countryName(code, locale);
  return { t, country, title: t('country.title', { country }), description: t(`countries.${code}.description`) };
}

/**
 * Indexed in English and the country's own languages (cryptoCountryLocales).
 * Elsewhere the page is served with noindex,follow and without canonical or
 * hreflang, like the country calculator pages.
 */
export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale, country: param } = await params;
  const c = resolve(locale, param);
  const { title, description } = await texts(locale, c.code);
  const locales = cryptoCountryLocales(c.code);
  if (!locales.includes(locale)) return { title, description, robots: { index: false, follow: true } };
  return publicPageMetadata({ locale, path: cryptoCountryPath(c.code), title, description, locales });
}

export default async function CryptoTaxCountryPage({ params }: { params: Promise<Params> }) {
  const { locale, country: param } = await params;
  setRequestLocale(locale);
  const c = resolve(locale, param);
  const { t, country, title, description } = await texts(locale, c.code);
  const tools = await getTranslations('tools');
  const format = await getFormatter();
  const path = cryptoCountryPath(c.code);
  const hub = `/guides/${CRYPTO_TAX_SLUG}`;
  const crumbs: [string, string][] = [
    [tools('menu.guides'), '/guides'],
    [t('name'), hub],
    [country, path]
  ];
  const updated = format.dateTime(new Date(`${c.checked}T12:00:00Z`), { dateStyle: 'long', timeZone: 'Europe/Prague' });
  // On another country's page every country by name, CZ and SK among them.
  const others = liveCryptoCountries(locale, isLegacyCountry(c.code)).filter((o) => o.code !== c.code);
  const inText = countryInText(c.code, locale, country);
  const faq = FAQ_SECTIONS.flatMap((s) => {
    const a = s === 'regime' ? t(`countries.${c.code}.lead`) : (t.raw(`countries.${c.code}.${s}`) as string[])[0];
    return a ? [{ q: t(`country.faq.${s}Q`, { country: inText }), a }] : [];
  });

  return (
    <article className="container py-6 sm:py-12">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(guideArticleLd(locale, path, title, description, c.checked))} />
      {/* Same three rungs as the <nav> below. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(breadcrumbLd(locale, crumbs))} />
      {/* Exactly the entries of the FaqList below. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(faqLd(faq))} />
      <ToolTabs kind="guides" current={CRYPTO_TAX_SLUG} />
      <nav aria-label="Breadcrumb" className="truncate text-sm text-muted-foreground">
        <Link href="/guides" className="hover:text-foreground">
          {crumbs[0]![0]}
        </Link>
        <span className="mx-2">/</span>
        <Link href={hub} className="hover:text-foreground">
          {crumbs[1]![0]}
        </Link>
        <span className="mx-2">/</span>
        <span className="text-foreground">{country}</span>
      </nav>
      <div className="mt-3 flex items-start gap-4 sm:mt-4">
        <span className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary sm:flex">
          <Bitcoin className="h-6 w-6" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h1 className="max-w-3xl text-2xl font-extrabold tracking-tight sm:text-4xl">{title}</h1>
          <p className="mt-2 max-w-2xl text-muted-foreground sm:mt-3 sm:text-lg">{t(`countries.${c.code}.lead`)}</p>
        </div>
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        {tools('common.updated')}: <time dateTime={c.checked}>{updated}</time>
      </p>
      <div className="mt-8 max-w-2xl space-y-10 sm:mt-10">
        {SECTIONS.map((s) => (
          <GuideSection key={s} title={t(`country.${s}Title`)}>
            {(t.raw(`countries.${c.code}.${s}`) as string[]).map((p) => (
              <p key={p}>{p}</p>
            ))}
          </GuideSection>
        ))}
        <GuideSection title={t('country.sourcesTitle')}>
          <ul className="space-y-1.5">
            {c.sources.map((s) => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="noopener" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                  {s.title}
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        </GuideSection>
        <section>
          <FaqList title={t('country.faqTitle', { country: inText })} faq={faq} />
        </section>
        <p>
          <Link href={hub} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {t('country.hubLink')}
          </Link>
        </p>
      </div>
      <div className="mt-12 max-w-2xl">
        <GuideSources checked={c.checked} officialUrl={c.sources[0]!.url} officialLabel={c.sources[0]!.title} disclaimer={t('country.disclaimer')} />
      </div>
      <div className="mt-12">
        <CountryMoreLinks code={c.code} locale={locale} current={path} />
      </div>
      {others.length > 0 && (
        <nav aria-labelledby="crypto-countries" className="mt-12 max-w-2xl">
          <h2 id="crypto-countries" className="text-xl font-semibold">
            {t('country.otherCountries')}
          </h2>
          {/* data-country-picker: every country by name, which scripts/sweep-home-market-text.mjs skips. */}
          <ul data-country-picker className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
            {others.map((o) => (
              <li key={o.code}>
                <Link href={cryptoCountryPath(o.code)} className="text-primary hover:underline">
                  {countryName(o.code, locale)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <div className="mt-12">
        <SignupCta />
      </div>
      <div className="mt-12 max-w-2xl">
        <NewsletterSignup source="guides" />
      </div>
      <div className="mt-12">
        <RelatedTools current={CRYPTO_TAX_SLUG} />
      </div>
    </article>
  );
}
