import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { countryDeadlineList, countryPack, countryToolIndexable } from '@faktur/cz-compliance';
import { CountryToolShell, countryToolMetadata, resolveToolCountry } from '@/components/public-tools/country-tool-parts';
import { PackTaxCalendar, type CalendarRow } from '@/components/public-tools/pack-tax-calendar';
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
