import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ArrowLeftRight } from 'lucide-react';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { COUNTRY_PACKS, fetchRateList, RATE_SOURCES, type RateList, type RateSourceSpec } from '@faktur/cz-compliance';
import { CountryBadge } from '@/components/public-tools/country-badge';
import { FxConverter } from '@/components/public-tools/fx-converter';
import { FxDatePicker } from '@/components/public-tools/fx-date-picker';
import { HowList, RelatedTools, SignupCta, ToolHeader, ToolNote } from '@/components/public-tools/parts';
import { ToolFaq, type FaqEntry } from '@/components/public-tools/tool-faq';
import { ToolTabs } from '@/components/public-tools/tool-tabs';
import { countryName, getRateSource, ratePagePath, rateSourceCountry } from '@/lib/country-tools';
import { jsonLd, publicPageMetadata, webPageLd } from '@/lib/seo';

/**
 * Official rate list of one central bank or tax authority, next to the ČNB
 * page (which keeps its own route). Same shape: a converter, the day picker
 * where the publisher keeps past lists as data, and the list itself with
 * the figures as published. The fetch goes through the same
 * @faktur/cz-compliance parser the backend uses for the VAT conversion.
 */
type Params = { locale: string; source: string };
type Props = { params: Promise<Params>; searchParams: Promise<{ date?: string | string[] }> };

export function generateStaticParams() {
  return RATE_SOURCES.map((s) => ({ source: s.id }));
}

async function texts(locale: string, s: RateSourceSpec) {
  const t = await getTranslations({ locale, namespace: 'countryTools' });
  const country = countryName(locale, rateSourceCountry(s), t('euroArea'));
  const vars = { bank: s.short, publisher: s.publisher, currency: s.base, base: s.base, country };
  return { t, vars, country };
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale, source } = await params;
  const s = getRateSource(source);
  if (!s) return {};
  const { t, vars } = await texts(locale, s);
  const metadata = publicPageMetadata({
    locale,
    path: ratePagePath(s),
    title: t('rates.title', vars),
    description: t(`rates.description.${s.frequency}`, vars)
  });
  // A dated view is a permutation of the page: crawlable, not indexed (as on the ČNB page).
  return (await searchParams).date != null ? { ...metadata, robots: { index: false, follow: true } } : metadata;
}

const today = () => new Date().toISOString().slice(0, 10);

/** A real past day the publisher has data for, or null (the latest list). */
function parseDay(value: string | string[] | undefined, s: RateSourceSpec): string | null {
  if (!s.earliest || typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T12:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) return null;
  return value >= s.earliest && value < today() ? value : null;
}

/** Past lists never change, so they are cached for a month; the latest one hourly. */
function loadList(s: RateSourceSpec, day: string | null): Promise<RateList | null> {
  const revalidate = day ? 30 * 86400 : 3600;
  return fetchRateList(s, day, (url, init) => fetch(url, { ...init, next: { revalidate } }), 6000);
}

export default async function RateSourcePage({ params, searchParams }: Props) {
  const { locale, source } = await params;
  const s = getRateSource(source);
  if (!s) notFound();
  setRequestLocale(locale);
  const { t, vars, country } = await texts(locale, s);
  const tools = await getTranslations('tools');
  const format = await getFormatter();
  const day = parseDay((await searchParams).date, s);
  const list = await loadList(s, day);
  const long = (iso: string) => format.dateTime(new Date(`${iso}T12:00:00Z`), { dateStyle: 'long', timeZone: 'UTC' });
  const listDate = list ? long(list.date) : null;
  const path = ratePagePath(s);
  // The VAT rule of the pack, when the law of that country names this list.
  const pack = Object.values(COUNTRY_PACKS).find((p) => p.vatExchangeRate?.source === s.id);
  const vat = pack?.vatExchangeRate;
  const rates: [string, number][] = list ? list.rows.map((r) => [r.code, r.perUnit]) : [];
  // Answered from the source's own spec, the list shown in the table and the pack's VAT rule, the facts
  // the page states elsewhere too. The rate question quotes the euro (the dollar on a euro list) from
  // that same list, so it is only there when the list loaded.
  const f = await getTranslations('calculatorFaq.rateSource');
  const quote = list?.rows.find((r) => r.code === (s.base === 'EUR' ? 'USD' : 'EUR'));
  const faq: FaqEntry[] = [
    ...(quote && listDate
      ? [
          {
            q: f('rate.q', { ...vars, code: quote.code }),
            a: f('rate.a', { ...vars, code: quote.code, value: format.number(quote.perUnit, { maximumFractionDigits: 4 }), date: listDate })
          }
        ]
      : []),
    { q: f('frequency.q', vars), a: f(`frequency.${s.frequency}`, vars) },
    { q: f('past.q', vars), a: s.earliest ? f('past.a', { ...vars, date: long(s.earliest) }) : t('rates.latestOnly', vars) },
    { q: f('vat.q', vars), a: vat ? t('rates.vatRule', { ...vars, rule: vat.rule }) : t('rates.noVatRule', vars) }
  ];
  const number = (n: number, max = 6) => format.number(n, { minimumFractionDigits: 2, maximumFractionDigits: max });

  return (
    <section className="container py-6 sm:py-12">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(webPageLd(locale, path, 'WebPage', t('rates.title', vars), t(`rates.description.${s.frequency}`, vars)))} />
      <ToolTabs kind="calculators" current={path} />
      <ToolHeader
        hubHref="/calculators"
        hubLabel={tools('menu.calculators')}
        name={t('rates.name', vars)}
        title={t('rates.title', vars)}
        lead={t(`rates.sources.${s.id}`, vars)}
        icon={ArrowLeftRight}
        badge={<CountryBadge country={rateSourceCountry(s)} />}
      />

      <div className="mt-6 sm:mt-8">
        <div className="mb-6">
          {s.earliest ? (
            <FxDatePicker value={day} max={today()} min={s.earliest} />
          ) : (
            <p className="text-sm text-muted-foreground">{t('rates.latestOnly', vars)}</p>
          )}
          {list && day && list.date !== day && <p className="mt-2 text-sm text-muted-foreground">{t('rates.fallback', { ...vars, day: long(day), date: listDate! })}</p>}
        </div>
        {list ? (
          <FxConverter rates={rates} base={s.base} crossNote={t('rates.crossNote', vars)} />
        ) : (
          <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground sm:p-5">{t('rates.unavailable', vars)}</p>
        )}
      </div>

      <div className="mt-6">
        <ToolNote />
      </div>

      <div className="mt-12 space-y-10">
        {list && (
          <div className="max-w-2xl overflow-x-auto rounded-xl border border-border bg-card p-4 sm:p-5">
            <h2 className="font-semibold">
              {t('rates.listDate', { ...vars, date: listDate! })}
              <span className="font-normal text-muted-foreground"> · {t(`rates.frequency.${s.frequency}`)}</span>
            </h2>
            <table className="mt-3 w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-muted-foreground">
                  <th scope="col" className="py-2 font-medium">
                    {t('rates.code')}
                  </th>
                  <th scope="col" className="py-2 text-right font-medium">
                    {t('rates.perUnit', vars)}
                  </th>
                  <th scope="col" className="py-2 text-right font-medium">
                    {t('rates.quoted')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.rows.map((r) => (
                  <tr key={r.code} className="border-b border-border last:border-0">
                    <th scope="row" className="py-1.5 text-left font-medium">
                      {r.code}
                    </th>
                    <td className="py-1.5 text-right tabular-nums">{number(r.perUnit)}</td>
                    <td className="py-1.5 text-right tabular-nums text-muted-foreground">
                      {s.quote === 'per_base'
                        ? t('rates.quotedPerBase', { value: number(r.quoted), code: r.code, base: s.base })
                        : t('rates.quotedPerUnits', { value: number(r.quoted), units: r.units, code: r.code, base: s.base })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 text-xs text-muted-foreground">
              <a href={s.page} target="_blank" rel="noopener" className="hover:text-foreground hover:underline">
                {t('rates.source', vars)}
              </a>
            </p>
          </div>
        )}

        <div className="max-w-3xl">
          <HowList
            title={tools('common.howTitle')}
            items={[
              vat ? t('rates.vatRule', { ...vars, rule: vat.rule }) : t('rates.noVatRule', vars),
              t(`rates.how.${s.quote}`, vars),
              t('rates.how.cross', vars),
              t('rates.how.cache', vars)
            ]}
          />
          {vat && (
            <p className="mt-3 text-sm">
              <a href={vat.legalSource.url} target="_blank" rel="noopener" className="font-medium text-primary hover:underline">
                {vat.legalSource.title}
              </a>
            </p>
          )}
          <p className="mt-3 text-xs text-muted-foreground">{t('checked', { date: long(s.checked), country })}</p>
        </div>
      </div>

      <ToolFaq faq={faq} />

      <div className="mt-12">
        <SignupCta />
      </div>
      <div className="mt-12">
        <RelatedTools current={path} />
      </div>
    </section>
  );
}
