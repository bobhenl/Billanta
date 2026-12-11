import type { Metadata } from 'next';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { countryDeadlineList, countryPack, countryToolIndexable, countryVatView, hasCalculableTax, localized } from '@faktur/cz-compliance';
import { CountryToolShell, countryToolMetadata, resolveToolCountry } from '@/components/public-tools/country-tool-parts';
import { PackTaxCalendar, type CalendarRow } from '@/components/public-tools/pack-tax-calendar';
import type { FaqEntry } from '@/components/public-tools/tool-faq';
import { packDeadlineText } from '@/lib/pack-labels';
import { taxValues, type TaxPhrases } from '@/lib/tax-names';
import { countryName, countryOptions, toolToday } from '@/lib/tool-countries';

const TOOL = 'tax-calendar';
type Params = { locale: string; country: string };

// Countries are switched on at run time (EXTRA_COUNTRIES) and the years roll over on 1 January: refreshed daily.
export const revalidate = 86400;
export function generateStaticParams() {
  return [];
}

const year = () => Number(toolToday().slice(0, 4));

// Deadline kinds that are a consumption-tax return or an income-tax return, for the two questions
// people ask by name. Payments, advances, sales lists and the Italian LIPE settlement report are
// left out: they are not the return.
const VAT_RETURN = /^(vat_return|vat_monthly|vat_quarterly|vat3_|vat_rtd|vat_preliminary|vat_final|gst_monthly|gst_two_monthly|gst_six_monthly|gst_f5|gst_hst_(monthly|quarterly|annual_return)|bas_|consumption_tax)/;
const INCOME_RETURN = /^(income_tax_return|self_assessment$|annual_income_tax|income_tax_individual|individual_return|t1_return|form_b|annual_returns|income_tax$)/;

async function texts(locale: string, code: string) {
  const t = await getTranslations({ locale, namespace: 'tools.countryTools.calendar' });
  const country = countryName(code, locale);
  const count = countryDeadlineList(code, year())?.length ?? 0;
  return { country, title: t('title', { country, year: year() }), description: t('description', { country, year: year(), count }) };
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale, country } = await params;
  const code = resolveToolCountry(TOOL, locale, country);
  const { title, description } = await texts(locale, code);
  return countryToolMetadata({ tool: TOOL, code, locale, title, description });
}

export default async function CountryTaxCalendarPage({ params }: { params: Promise<Params> }) {
  const { locale, country: param } = await params;
  setRequestLocale(locale);
  const code = resolveToolCountry(TOOL, locale, param);
  const { country, title, description } = await texts(locale, code);
  const t = await getTranslations('tools.countryTools.calendar');
  const tDeadlines = await getTranslations('packDeadlines');
  const taxes = taxValues(code, locale, (await getTranslations()).raw('taxNames') as TaxPhrases, (await getTranslations('countrySample'))('taxFallback'));
  const y = year();
  const years = [y, y + 1].map((yr) => ({
    year: yr,
    rows: (countryDeadlineList(code, yr) ?? []).map(
      (d): CalendarRow => {
        // A structured label reads in the page language; a kind without one keeps the pack's own title.
        const text = packDeadlineText(tDeadlines, locale, code, d, taxes);
        const lang = text.translated || d.title[locale] ? locale : 'en';
        return { date: d.date, title: text.title, titleLang: lang, ...(text.note ? { appliesTo: text.note, appliesToLang: lang } : {}) };
      }
    )
  }));
  const pack = countryPack(code)!;
  const english = locale !== 'en' && years[0]!.rows.some((r) => r.titleLang === 'en');

  // From the same rows the calendar draws. The next deadline is the server's day, and the page is
  // rebuilt daily (revalidate), so the answer is at most a day behind the widget's own marker.
  const f = await getTranslations('calculatorFaq.calendarCountry');
  const format = await getFormatter();
  const today = toolToday();
  const date = (iso: string) => format.dateTime(new Date(`${iso}T12:00:00Z`), { dateStyle: 'long', timeZone: 'UTC' });
  // The same order as rows, so an index pairs a row with its pack kind.
  const dated = years.flatMap((yr) => (countryDeadlineList(code, yr.year) ?? []).map((d, i) => ({ kind: d.kind, row: yr.rows[i]!, year: yr.year })));
  const upcoming = (kinds: RegExp) => dated.filter((d) => kinds.test(d.kind) && d.row.date >= today);
  const vatView = countryVatView(code, today);
  const tax = vatView && hasCalculableTax(vatView) ? localized(vatView.name, locale) : null;
  const vatNext = tax ? upcoming(VAT_RETURN)[0] : undefined;
  const incomeNext = upcoming(INCOME_RETURN)[0];
  const next = years.flatMap((yr) => yr.rows).find((r) => r.date >= today);
  const faq: FaqEntry[] = [
    ...(vatNext && tax
      ? [
          {
            q: f('vat.q', { country, tax }),
            a: f('vat.a', {
              country,
              tax,
              date: date(vatNext.row.date),
              title: vatNext.row.title,
              year: vatNext.year,
              count: dated.filter((d) => d.year === vatNext.year && VAT_RETURN.test(d.kind)).length
            })
          }
        ]
      : []),
    ...(incomeNext ? [{ q: f('income.q', { country }), a: f('income.a', { country, date: date(incomeNext.row.date), title: incomeNext.row.title }) }] : []),
    ...(next
      ? [{ q: f('next.q', { country }), a: f('next.a', { country, title: next.title, date: date(next.date) }) }]
      : []),
    { q: f('count.q', { country, year: y }), a: f('count.a', { country, year: y, count: years[0]!.rows.length }) }
  ];

  return (
    <CountryToolShell
      tool={TOOL}
      code={code}
      locale={locale}
      title={title}
      description={description}
      lead={t('lead', { country })}
      sources={pack.sources ?? []}
      verifiedAt={pack.verifiedAt}
      faq={faq}
      after={
        (english || !countryToolIndexable(TOOL, code, toolToday())) && (
          <section className="space-y-2 text-sm text-muted-foreground">
            {!countryToolIndexable(TOOL, code, toolToday()) && <p>{t('few', { country })}</p>}
            {english && <p>{t('englishTitles')}</p>}
          </section>
        )
      }
    >
      <PackTaxCalendar code={code} years={years} countries={countryOptions(TOOL, locale, false)} />
    </CountryToolShell>
  );
}
