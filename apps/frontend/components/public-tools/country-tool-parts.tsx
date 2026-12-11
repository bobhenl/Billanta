import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { getFormatter, getTranslations } from 'next-intl/server';
import { ArrowRight, ExternalLink, Globe2, MapPin } from 'lucide-react';
import { countryToolAvailable, countryToolIndexable, isLegacyCountry, VIES_COUNTRIES } from '@faktur/cz-compliance';
import { Link } from '@/i18n/navigation';
import { VisitorCountryFirst } from '@/components/country-resources';
import { NewsletterSignup } from '@/components/newsletter-signup';
import { CountryMoreLinks } from '@/components/public-tools/country-more-links';
import { RelatedTools, SignupCta, InvoiceCta, ToolNote } from '@/components/public-tools/parts';
import { ToolTabs } from '@/components/public-tools/tool-tabs';
import { ToolFaq, type FaqEntry } from '@/components/public-tools/tool-faq';
import { getCalculator, isPublishedIn } from '@/lib/public-tools';
import { breadcrumbLd, jsonLd, publicPageMetadata, webPageLd } from '@/lib/seo';
import {
  countryName,
  countryPageLocales,
  countryToolPath,
  isLivePackCountry,
  livePackCountries,
  NATIONAL_TOOLS,
  sortCountries,
  suggestedCountry,
  toolCountries,
  toolToday,
  type CountryTool
} from '@/lib/tool-countries';

/**
 * Pieces of the per-country calculator pages (`/calculators/<tool>/<cc>`)
 * and the links that lead to them from the original CZ / SK pages.
 */

const toolKey = (tool: CountryTool) => getCalculator(tool)!.key;

/**
 * The country of a `[country]` route, or the response that replaces the
 * page: lower case is the one URL (upper case redirects), CZ and SK live on
 * the original page, and a country that is not live or has no data for the
 * tool answers 404, the same predicate the sitemap uses.
 */
export function resolveToolCountry(tool: CountryTool, locale: string, param: string): string {
  const code = param.toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) notFound();
  if (isLegacyCountry(code)) permanentRedirect(`/${locale}/calculators/${tool}${code === 'SK' ? '?country=sk' : ''}`);
  if (param !== param.toLowerCase()) permanentRedirect(`/${locale}${countryToolPath(tool, code)}`);
  if (!isLivePackCountry(code) || !countryToolAvailable(tool, code, Number(toolToday().slice(0, 4)))) notFound();
  return code;
}

/**
 * A country page is indexed in English and the country's own languages
 * (countryPageLocales), and only when it has content of its own
 * (countryToolIndexable). In any other UI language it is served with the
 * interface translated, but noindex,follow and without canonical or
 * hreflang: a Czech copy of the UK VAT page has no audience of its own and
 * must not claim to be an alternate of the English one.
 */
export function countryToolMetadata({
  tool,
  code,
  locale,
  title,
  description
}: {
  tool: CountryTool;
  code: string;
  locale: string;
  title: string;
  description: string;
}): Metadata {
  const locales = countryToolIndexable(tool, code, toolToday()) ? countryPageLocales(code) : [];
  if (!locales.includes(locale)) return { title, description, robots: { index: false, follow: true } };
  return publicPageMetadata({ locale, path: countryToolPath(tool, code), title, description, locales });
}

/**
 * Shell of a country page. The visible trail has three rungs (Calculators /
 * tool / country), so unlike the two-rung original pages it carries a
 * BreadcrumbList, built from the same labels in the same order.
 */
export async function CountryToolShell({
  tool,
  code,
  locale,
  title,
  description,
  lead,
  children,
  after,
  sources,
  verifiedAt,
  faq = []
}: {
  tool: CountryTool;
  code: string;
  locale: string;
  title: string;
  description: string;
  lead: React.ReactNode;
  children: React.ReactNode;
  after?: React.ReactNode;
  sources: readonly { title: string; url: string }[];
  verifiedAt: string;
  /** Questions answered from the same country data the page shows. */
  faq?: FaqEntry[];
}) {
  const t = await getTranslations('tools');
  const format = await getFormatter();
  const c = getCalculator(tool)!;
  const Icon = c.icon;
  const path = countryToolPath(tool, code);
  const country = countryName(code, locale);
  const crumbs: [string, string][] = [
    [t('menu.calculators'), '/calculators'],
    [t(`calculators.items.${c.key}.name`), `/calculators/${tool}`],
    [country, path]
  ];
  const checked = format.dateTime(new Date(`${verifiedAt}T12:00:00Z`), { dateStyle: 'long', timeZone: 'UTC' });
  const uniqueSources = sources.filter((s, i) => sources.findIndex((x) => x.url === s.url) === i);
  return (
    <section className="container py-6 sm:py-12">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(webPageLd(locale, path, 'WebPage', title, description))} />
      {/* Same three rungs as the <nav> below. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(breadcrumbLd(locale, crumbs))} />
      <ToolTabs kind="calculators" current={tool} />
      <nav aria-label="Breadcrumb" className="truncate text-sm text-muted-foreground">
        <Link href="/calculators" className="hover:text-foreground">
          {crumbs[0]![0]}
        </Link>
        <span className="mx-2">/</span>
        <Link href={`/calculators/${tool}`} className="hover:text-foreground">
          {crumbs[1]![0]}
        </Link>
        <span className="mx-2">/</span>
        <span className="text-foreground">{country}</span>
      </nav>
      <div className="mt-3 flex items-start gap-4 sm:mt-4">
        <span className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary sm:flex">
          <Icon className="h-6 w-6" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h1 className="max-w-3xl text-2xl font-extrabold tracking-tight sm:text-4xl">{title}</h1>
          <p className="mt-2 max-w-2xl text-muted-foreground sm:mt-3 sm:text-lg">{lead}</p>
        </div>
      </div>
      <div className="mt-6 sm:mt-8">{children}</div>
      {after && <div className="mt-12 max-w-3xl space-y-10">{after}</div>}
      <ToolFaq faq={faq} />
      <aside className="mt-12 max-w-3xl space-y-2 rounded-xl border border-border bg-card p-4 text-sm">
        <p className="font-semibold">{t('countryTools.checked', { date: checked })}</p>
        <p className="leading-relaxed text-muted-foreground">{t('countryTools.disclaimer')}</p>
        {uniqueSources.length > 0 && (
          <ul className="space-y-1">
            {uniqueSources.map((s) => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="noopener" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                  {s.title}
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        )}
      </aside>
      <div className="mt-6">
        <ToolNote />
      </div>
      <div className="mt-12">
        <CountrySwitchLinks tool={tool} locale={locale} current={code} />
      </div>
      <div className="mt-12">
        <CountryMoreLinks code={code} locale={locale} current={path} />
      </div>
      <div className="mt-12">{tool === 'invoice-requirements' ? <InvoiceCta /> : <SignupCta />}</div>
      <div className="mt-12 max-w-3xl">
        <NewsletterSignup source="calculators" />
      </div>
      <div className="mt-12">
        <RelatedTools current={tool} />
      </div>
    </section>
  );
}

/**
 * Plain links to the same tool in every live country, rendered on the
 * server so crawlers reach the country pages without the picker. Nothing
 * while only CZ and SK are live.
 */
export async function CountrySwitchLinks({ tool, locale, current }: { tool: CountryTool; locale: string; current: string }) {
  const packs = toolCountries(tool);
  if (packs.length === 0) return null;
  const t = await getTranslations('tools');
  const codes = sortCountries(['CZ', 'SK', ...packs], locale, isLegacyCountry(current)).filter((c) => c !== current);
  return (
    <nav aria-labelledby={`countries-${tool}`} className="max-w-3xl">
      <h2 id={`countries-${tool}`} className="text-xl font-semibold">
        {t('countryTools.otherCountries', { tool: t(`calculators.items.${toolKey(tool)}.name`) })}
      </h2>
      {/* data-country-picker: every country by name, which scripts/sweep-home-market-text.mjs skips. */}
      <ul data-country-picker className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
        {/* A visitor from elsewhere gets their own country first. */}
        <VisitorCountryFirst
          byName={sortCountries(codes, locale, false)}
          items={codes.map((code) => ({
            code,
            node: (
              <li key={code}>
                <Link
                  href={isLegacyCountry(code) && code === 'SK' ? `/calculators/${tool}?country=sk` : countryToolPath(tool, code)}
                  className="text-primary hover:underline"
                >
                  {countryName(code, locale)}
                </Link>
              </li>
            )
          }))}
        />
      </ul>
    </nav>
  );
}

/** "Applies to: Czechia. Elsewhere: …" under the heading of a one-country calculator (NATIONAL_TOOLS). */
export async function ToolScope({ slug, locale }: { slug: string; locale: string }) {
  const scope = NATIONAL_TOOLS[slug];
  if (!scope) return null;
  const t = await getTranslations('tools');
  const elsewhere = scope.elsewhere.map((e) => ({ ...e, tool: getCalculator(e.slug) })).filter((e) => e.tool && isPublishedIn(e.tool, locale));
  return (
    <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
      <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{t('countryTools.scope.appliesTo', { countries: scope.countries.map((c) => countryName(c, locale)).join(', ') })}</span>
      {elsewhere.map((e) => (
        <Link key={e.slug} href={`/calculators/${e.slug}`} className="font-medium text-primary hover:underline">
          {e.country
            ? t('countryTools.scope.forCountry', { country: countryName(e.country, locale), tool: t(`calculators.items.${e.tool!.key}.name`) })
            : t('countryTools.scope.otherCountries', { tool: t(`calculators.items.${e.tool!.key}.name`) })}
        </Link>
      ))}
    </p>
  );
}

/**
 * What the company lookup searches for each live country: its own register
 * where the picker has one, the EU VAT register (VIES) for the rest of the
 * EU, otherwise only the worldwide LEI register. Server-rendered, so the one
 * lookup page says honestly what it covers instead of a page per country.
 */
export async function LookupCoverage({ locale }: { locale: string }) {
  const packs = livePackCountries();
  if (packs.length === 0) return null;
  const t = await getTranslations();
  const vies = VIES_COUNTRIES as readonly string[];
  // The picker's options (components/registry-picker.tsx) are exactly the keys under registry.options.
  const source = (code: string) =>
    t.has(`registry.options.${code}`)
      ? t(`registry.options.${code}`)
      : vies.includes(code === 'GR' ? 'EL' : code)
        ? t('tools.countryTools.lookup.vies')
        : t('tools.countryTools.lookup.lei');
  return (
    <section className="max-w-3xl">
      <h2 className="text-xl font-semibold">{t('tools.countryTools.lookup.title')}</h2>
      <p className="mt-2 text-sm text-muted-foreground">{t('tools.countryTools.lookup.lead')}</p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-muted-foreground">
            <tr className="border-b border-border">
              <th className="py-2 pr-4 font-medium">{t('tools.countryTools.lookup.country')}</th>
              <th className="py-2 font-medium">{t('tools.countryTools.lookup.source')}</th>
            </tr>
          </thead>
          {/* data-country-picker: every country's register, ARES for Czechia among them, which scripts/sweep-home-market-text.mjs skips. */}
          <tbody data-country-picker>
            <VisitorCountryFirst
              byName={sortCountries(['CZ', 'SK', ...packs], locale, false)}
              items={sortCountries(['CZ', 'SK', ...packs], locale).map((code) => ({
                code,
                node: (
                  <tr key={code} className="border-b border-border/60">
                    <td className="py-2 pr-4">{countryName(code, locale)}</td>
                    <td className="py-2 text-muted-foreground">{source(code)}</td>
                  </tr>
                )
              }))}
            />
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** On an original page in German, Polish…: a pointer to the page of that country when it is live. */
export async function CountrySuggestion({ tool, locale }: { tool: CountryTool; locale: string }) {
  const code = suggestedCountry(tool, locale);
  if (!code) return null;
  const t = await getTranslations('tools.countryTools');
  const country = countryName(code, locale);
  return (
    <Link
      href={countryToolPath(tool, code)}
      className="mb-6 flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm font-medium hover:bg-primary/10"
    >
      <Globe2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      <span className="flex-1">{t('suggestion', { country })}</span>
      <ArrowRight className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
    </Link>
  );
}
