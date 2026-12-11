import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ExternalLink, Scale } from 'lucide-react';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { SIMPLIFIED_REGIMES } from '@faktur/cz-compliance';
import { CountryBadge } from '@/components/public-tools/country-badge';
import { HowList, RelatedTools, SignupCta, ToolDisclaimer, ToolHeader } from '@/components/public-tools/parts';
import { RegimeCalculator } from '@/components/public-tools/regime-calculator';
import { ToolFaq, type FaqEntry } from '@/components/public-tools/tool-faq';
import { ToolTabs } from '@/components/public-tools/tool-tabs';
import { countryName, getRegime, regimePagePath } from '@/lib/country-tools';
import { jsonLd, publicPageMetadata, webPageLd } from '@/lib/seo';

/**
 * One simplified income-tax regime of another country (IT forfettario, FR
 * micro-entrepreneur…). The figures and the formula are in
 * @faktur/cz-compliance with their official sources, which this page lists
 * under the calculator with the date they were checked.
 */
type Params = { locale: string; regime: string };

export function generateStaticParams() {
  return SIMPLIFIED_REGIMES.map((r) => ({ regime: r.id }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale, regime } = await params;
  const r = getRegime(regime);
  if (!r) return {};
  const t = await getTranslations({ locale, namespace: `countryTools.regimes.${r.id}` });
  return publicPageMetadata({ locale, path: regimePagePath(r), title: t('title'), description: t('description') });
}

export default async function RegimePage({ params }: { params: Promise<Params> }) {
  const { locale, regime } = await params;
  const r = getRegime(regime);
  if (!r) notFound();
  setRequestLocale(locale);
  const t = await getTranslations(`countryTools.regimes.${r.id}`);
  const tc = await getTranslations('countryTools');
  const tools = await getTranslations('tools');
  const format = await getFormatter();
  const path = regimePagePath(r);
  const country = countryName(locale, r.country, tc('euroArea'));
  const checked = format.dateTime(new Date(`${r.checked}T12:00:00Z`), { dateStyle: 'long', timeZone: 'UTC' });

  // The questions come from what the page already says: the lead, the first rules of How it works,
  // and the calculator's own result for its starting values (the figure a visitor sees first).
  const f = await getTranslations('calculatorFaq.regime');
  const name = f(`names.${r.id}`);
  const how = t.raw('how') as string[];
  const money = (n: number) => format.number(n, { style: 'currency', currency: r.currency, maximumFractionDigits: 0 });
  const result = r.compute(r.defaults).lines.find((l) => l.strong);
  const revenue = Number(r.defaults.revenue);
  const faq: FaqEntry[] = [
    { q: f('what.q', { name, country }), a: t('lead') },
    { q: f('how.q', { name, country, year: r.year }), a: how.slice(0, 2).join(' ') },
    ...(result && revenue > 0
      ? [
          {
            q: f('example.q', { name, revenue: money(revenue) }),
            a: f('example.a', { label: t(`lines.${result.key}`), amount: money(result.amount), year: r.year })
          }
        ]
      : [])
  ];

  return (
    <section className="container py-6 sm:py-12">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(webPageLd(locale, path, 'WebPage', t('title'), t('description')))} />
      <ToolTabs kind="calculators" current={path} />
      <ToolHeader
        hubHref="/calculators"
        hubLabel={tools('menu.calculators')}
        name={t('name')}
        title={t('title')}
        lead={t('lead')}
        icon={Scale}
        badge={<CountryBadge country={r.country} />}
      />
      <div className="mt-6 sm:mt-8">
        <RegimeCalculator id={r.id} />
      </div>
      <div className="mt-6">
        <ToolDisclaimer validity={tc('regimes.common.validFor', { year: r.year })} text={tc('regimes.common.disclaimer', { country })} />
      </div>
      <div className="mt-12 max-w-3xl">
        <HowList title={tools('common.howTitle')} items={t.raw('how') as string[]} />
      </div>
      <div className="mt-8 max-w-3xl">
        <h2 className="text-xl font-semibold">{tc('regimes.common.sources')}</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {r.sources.map((s) => (
            <li key={s.url}>
              <a href={s.url} target="_blank" rel="noopener" className="inline-flex items-start gap-1 font-medium text-primary hover:underline">
                {s.title}
                <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">{tc('checked', { date: checked })}</p>
      </div>
      <div className="mt-12">
        <ToolFaq faq={faq} />
      </div>
      <div className="mt-12">
        <SignupCta />
      </div>
      <div className="mt-12">
        <RelatedTools current={path} />
      </div>
    </section>
  );
}
