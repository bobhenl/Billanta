import type { Metadata } from 'next';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { VAT_RATES } from '@faktur/cz-compliance';
import { EmbedSection } from '@/components/embed-section';
import { CalculatorPage, calculatorMetadata } from '@/components/public-tools/calculator-page';
import { CountrySuggestion, CountrySwitchLinks } from '@/components/public-tools/country-tool-parts';
import { toolFaq } from '@/components/public-tools/tool-faq';
import { VatCalculator } from '@/components/public-tools/vat-calculator';
import { countryOptions } from '@/lib/tool-countries';

const SLUG = 'vat';
type Params = { locale: string };

// The country picker lists the countries switched on at run time (EXTRA_COUNTRIES).
export const revalidate = 3600;

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale } = await params;
  return calculatorMetadata(SLUG, locale);
}

export default async function VatCalculatorPage({ params }: { params: Promise<Params> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('tools');
  const format = await getFormatter();
  const since = (d: string) => format.dateTime(new Date(`${d}T12:00:00Z`), { dateStyle: 'long', timeZone: 'Europe/Prague' });
  const validity = (['CZ', 'SK'] as const)
    .map((c) => `${t(`calculators.items.vat.countries.${c}`)}: ${VAT_RATES[c].rates.join(', ')} %. ${t('common.ratesSince', { date: since(VAT_RATES[c].since) })}`)
    .join(' ');
  // The FAQ quotes the same rate table as the widget and the validity line; the worked example uses the Czech standard rate.
  const rates = (c: 'CZ' | 'SK') => VAT_RATES[c].rates.map((r) => `${r} %`).join(', ');
  const standard = VAT_RATES.CZ.rates[0]!;
  const faq = await toolFaq('vat', {
    czRates: rates('CZ'),
    czSince: since(VAT_RATES.CZ.since),
    skRates: rates('SK'),
    skSince: since(VAT_RATES.SK.since),
    rate: standard,
    gross: format.number(1000 * (1 + standard / 100)),
    divisor: format.number(1 + standard / 100),
    net: format.number(1000),
    tax: format.number(1000 * (standard / 100))
  });
  return (
    <CalculatorPage
      slug={SLUG}
      locale={locale}
      validity={validity}
      faq={faq}
      after={
        <>
          <CountrySwitchLinks tool={SLUG} locale={locale} current={locale === 'sk' ? 'SK' : 'CZ'} />
          <EmbedSection section="calculator" tabs={['vat']} />
        </>
      }
    >
      <CountrySuggestion tool={SLUG} locale={locale} />
      <VatCalculator defaultCountry={locale === 'sk' ? 'SK' : 'CZ'} countries={countryOptions(SLUG, locale, true)} />
    </CalculatorPage>
  );
}
