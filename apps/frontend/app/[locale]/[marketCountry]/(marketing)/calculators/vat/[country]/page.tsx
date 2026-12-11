import type { Metadata } from 'next';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { countryVatView, hasCalculableTax, localized, type CountryVatView } from '@faktur/cz-compliance';
import { CountryToolShell, countryToolMetadata, resolveToolCountry } from '@/components/public-tools/country-tool-parts';
import { PackVatCalculator } from '@/components/public-tools/pack-vat-calculator';
import type { FaqEntry } from '@/components/public-tools/tool-faq';
import { countryName, countryOptions, toolToday } from '@/lib/tool-countries';

const TOOL = 'vat';
type Params = { locale: string; country: string };

// Countries are switched on at run time (EXTRA_COUNTRIES) and rates change on a date: rendered on demand, refreshed daily.
export const revalidate = 86400;
export function generateStaticParams() {
  return [];
}

async function texts(locale: string, code: string, view: CountryVatView) {
  const t = await getTranslations({ locale, namespace: 'tools.countryTools.vat' });
  const country = countryName(code, locale);
  const tax = localized(view.name, locale);
  if (!hasCalculableTax(view)) {
    return { country, tax, title: t('titleNone', { country }), description: t('descriptionNone', { country }), lead: t('none', { country }) };
  }
  if (view.rates.length === 0) {
    const all = view.regions.flatMap((r) => r.rates.map((x) => x.rate)).filter((x) => x > 0);
    return {
      country,
      tax,
      title: t('title', { tax, country }),
      description: t('descriptionRegions', { tax, country, min: Math.min(...all), max: Math.max(...all) }),
      lead: t('leadRegions')
    };
  }
  const rates = [...new Set(view.rates.map((r) => r.rate))].map((r) => `${r} %`).join(', ');
  return {
    country,
    tax,
    title: t('title', { tax, country }),
    description: t('description', { tax, country, rates }),
    lead: view.regions.length ? t('leadRegions') : t('lead')
  };
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale, country } = await params;
  const code = resolveToolCountry(TOOL, locale, country);
  const view = countryVatView(code, toolToday())!;
  const { title, description } = await texts(locale, code, view);
  return countryToolMetadata({ tool: TOOL, code, locale, title, description });
}

export default async function CountryVatPage({ params }: { params: Promise<Params> }) {
  const { locale, country: param } = await params;
  setRequestLocale(locale);
  const code = resolveToolCountry(TOOL, locale, param);
  const view = countryVatView(code, toolToday())!;
  const { country, tax, title, description, lead } = await texts(locale, code, view);
  const t = await getTranslations('tools.countryTools.vat');
  const format = await getFormatter();
  const day = (d: string) => format.dateTime(new Date(`${d}T12:00:00Z`), { dateStyle: 'long', timeZone: 'UTC' });
  const amount = (n: number, currency: string) => format.number(n, { style: 'currency', currency, maximumFractionDigits: 0 });
  const taxed = hasCalculableTax(view);
  const sources = [view.source, view.smallBusiness?.source].filter((s): s is { title: string; url: string } => !!s);
  const reverse = view.reverseCharge;
  const faq = await vatFaq(view, { country, tax, amount, day, number: (n) => format.number(n, { maximumFractionDigits: 4 }) });

  return (
    <CountryToolShell
      tool={TOOL}
      code={code}
      locale={locale}
      title={title}
      description={description}
      lead={lead}
      sources={sources}
      verifiedAt={view.verifiedAt}
      faq={faq}
      after={
        taxed && (
          <>
            {view.rates.length > 0 && (
              <section>
                <h2 className="text-xl font-semibold">{t('ratesTitle', { tax, country })}</h2>
                <RateTable rates={view.rates} t={t} />
                {view.validFrom && <p className="mt-2 text-sm text-muted-foreground">{t('since', { date: day(view.validFrom) })}</p>}
                {view.upcoming && (
                  <p className="mt-2 text-sm font-medium">
                    {t('upcoming', { date: day(view.upcoming.validFrom), rates: view.upcoming.rates.map((r) => `${r.rate} %`).join(', ') })}
                  </p>
                )}
              </section>
            )}
            {view.regions.length > 0 && (
              <section>
                <h2 className="text-xl font-semibold">{t('regionsTitle')}</h2>
                <p className="mt-2 text-sm text-muted-foreground">{t('regionsNote')}</p>
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="text-muted-foreground">
                      <tr className="border-b border-border">
                        <th className="py-2 pr-4 font-medium">{t('regionCol')}</th>
                        <th className="py-2 pr-4 font-medium">{t('rateCol')}</th>
                        <th className="py-2 font-medium">{t('appliesCol')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {view.regions.map((r) => (
                        <tr key={r.code} className="border-b border-border/60 align-top">
                          <td className="py-2 pr-4">{r.name}</td>
                          <td className="py-2 pr-4 tabular-nums">{r.rates.map((x) => `${x.rate} %`).join(', ')}</td>
                          <td lang="en" className="py-2 text-muted-foreground">
                            {[...new Set(r.rates.map((x) => x.appliesTo).filter(Boolean))].join('; ')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
            {(view.registrationThreshold || view.smallBusiness) && (
              <section>
                <h2 className="text-xl font-semibold">{t('registrationTitle')}</h2>
                {view.registrationThreshold && (
                  <p className="mt-3 text-sm leading-relaxed">
                    {t('threshold', { tax, amount: amount(view.registrationThreshold.amount, view.registrationThreshold.currency) })}
                  </p>
                )}
                {view.smallBusiness && (
                  <>
                    <p className="mt-3 text-sm leading-relaxed">
                      {t('smallBusiness', { tax, amount: amount(view.smallBusiness.threshold, view.smallBusiness.currency) })}
                    </p>
                    <Wording text={view.smallBusiness.invoiceNote} locale={locale} />
                  </>
                )}
              </section>
            )}
            {reverse && (reverse.crossBorder || reverse.domestic) && (
              <section>
                <h2 className="text-xl font-semibold">{t('reverseTitle')}</h2>
                {reverse.crossBorder && (
                  <>
                    <p className="mt-3 text-sm font-medium">{t('reverseCrossBorder')}</p>
                    <Wording text={reverse.crossBorder} locale={locale} />
                  </>
                )}
                {reverse.domestic && (
                  <>
                    <p className="mt-3 text-sm font-medium">{t('reverseDomestic')}</p>
                    <Wording text={reverse.domestic} locale={locale} />
                  </>
                )}
              </section>
            )}
          </>
        )
      }
    >
      {taxed ? (
        <PackVatCalculator view={view} taxName={tax} countryLabel={country} countries={countryOptions(TOOL, locale, false)} />
      ) : (
        <p className="max-w-2xl rounded-xl border border-border bg-card p-4 text-sm">{t('noneDetail', { country })}</p>
      )}
    </CountryToolShell>
  );
}

/**
 * Questions answered from the same pack view as the sections above, and only
 * for what the page shows: no rate question for a country without the tax,
 * no threshold question where the pack has no threshold. The notes an
 * invoice carries are quoted in the wording the page quotes (wording()).
 * Each question names the country and each answer opens with the figure,
 * the sentence an assistant quoting the page is likely to lift.
 */
async function vatFaq(
  view: CountryVatView,
  {
    country,
    tax,
    amount,
    day,
    number
  }: { country: string; tax: string; amount: (n: number, currency: string) => string; day: (d: string) => string; number: (n: number) => string }
): Promise<FaqEntry[]> {
  const t = await getTranslations('tools.countryTools.vat');
  const f = await getTranslations('calculatorFaq.vatCountry');
  const v = { country, tax };
  if (!hasCalculableTax(view)) return [{ q: f('none.q', v), a: `${t('none', v)} ${t('noneDetail', v)}` }];
  const out: FaqEntry[] = [];
  // Rates come highest first, so without a rate marked standard the highest one stands in.
  const standard = view.rates.find((r) => r.kind === 'standard') ?? view.rates[0];
  if (standard) {
    const others = view.rates.filter((r) => r !== standard);
    const rates = others.map((r) => `${r.rate} % (${t(`kinds.${r.kind}`)})`).join(', ');
    const upcoming = view.upcoming
      ? ` ${t('upcoming', { date: day(view.upcoming.validFrom), rates: view.upcoming.rates.map((r) => `${r.rate} %`).join(', ') })}`
      : '';
    const rest = others.length ? ` ${f('rates.others', { rates })}` : '';
    out.push({ q: f('rates.q', { ...v, year: toolToday().slice(0, 4) }), a: f('rates.a', { ...v, rate: standard.rate }) + rest + upcoming });
  } else if (view.regions.length > 0) {
    const all = view.regions.flatMap((r) => r.rates.map((x) => x.rate)).filter((x) => x > 0);
    out.push({ q: f('regions.q', v), a: f('regions.a', { ...v, min: Math.min(...all), max: Math.max(...all) }) });
  }
  if (view.registrationThreshold) {
    out.push({ q: f('register.q', v), a: f('register.a', { ...v, amount: amount(view.registrationThreshold.amount, view.registrationThreshold.currency) }) });
  }
  if (view.smallBusiness) {
    out.push({
      q: f('smallBusiness.q', v),
      a: f('smallBusiness.a', { ...v, amount: amount(view.smallBusiness.threshold, view.smallBusiness.currency), note: wording(view.smallBusiness.invoiceNote) })
    });
  }
  if (view.reverseCharge?.crossBorder) {
    out.push({ q: f('reverse.q', v), a: f('reverse.a', { ...v, note: wording(view.reverseCharge.crossBorder) }) });
  }
  out.push(
    standard
      ? { q: f('gross.q', v), a: f('gross.a', { ...v, rate: standard.rate, divisor: number(1 + standard.rate / 100) }) }
      : { q: f('gross.q', v), a: f('gross.local', v) }
  );
  return out;
}

/** The wording Wording() puts first: the country's own language, else English. */
function wording(text: Record<string, string | undefined> & { en: string }): string {
  const own = Object.entries(text).find(([l, v]) => l !== 'en' && v)?.[0];
  return text[own ?? 'en']!;
}

function RateTable({ rates, t }: { rates: CountryVatView['rates']; t: Awaited<ReturnType<typeof getTranslations<'tools.countryTools.vat'>>> }) {
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-muted-foreground">
          <tr className="border-b border-border">
            <th className="py-2 pr-4 font-medium">{t('rateCol')}</th>
            <th className="py-2 pr-4 font-medium">{t('kindCol')}</th>
            <th className="py-2 font-medium">{t('appliesCol')}</th>
          </tr>
        </thead>
        <tbody>
          {rates.map((r, i) => (
            <tr key={i} className="border-b border-border/60 align-top">
              <td className="py-2 pr-4 font-semibold tabular-nums">{r.rate} %</td>
              <td className="py-2 pr-4">{t(`kinds.${r.kind}`)}</td>
              <td lang="en" className="py-2 text-muted-foreground">
                {r.appliesTo ?? ''}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Wording an invoice carries, in the country's own language as the pack
 * gives it, with the English version under it when they differ.
 */
function Wording({ text, locale }: { text: Record<string, string | undefined> & { en: string }; locale: string }) {
  const own = Object.entries(text).find(([l, v]) => l !== 'en' && v)?.[0];
  const main = own ?? 'en';
  return (
    <blockquote className="mt-2 border-l-2 border-primary/40 pl-3 text-sm">
      <p lang={main}>{text[main]}</p>
      {own && locale !== own && text.en !== text[own] && (
        <p lang="en" className="mt-1 text-muted-foreground">
          {text.en}
        </p>
      )}
    </blockquote>
  );
}
