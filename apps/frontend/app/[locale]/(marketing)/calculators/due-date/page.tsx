import type { Metadata } from 'next';
import { CalculatorPage, calculatorMetadata } from '@/components/public-tools/calculator-page';
import { DueDateCalculator } from '@/components/public-tools/due-date-calculator';
import { countryName, livePackCountries, sortCountries } from '@/lib/tool-countries';

const SLUG = 'due-date';
type Params = { locale: string };

// The country picker lists the countries switched on at run time (EXTRA_COUNTRIES).
export const revalidate = 3600;

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale } = await params;
  return calculatorMetadata(SLUG, locale);
}

/**
 * One page for every country: the pack holidays have dates but no names,
 * so a page per country would be the same form with an invisible list
 * behind it. The picker switches in place instead of opening a URL.
 */
export default async function DueDatePage({ params }: { params: Promise<Params> }) {
  const { locale } = await params;
  const packs = livePackCountries();
  const countries = packs.length ? sortCountries(['CZ', 'SK', ...packs], locale).map((code) => ({ code, label: countryName(code, locale), href: null })) : [];
  return (
    <CalculatorPage slug={SLUG} locale={locale} disclaimer={false} cta="invoice">
      <DueDateCalculator defaultCountry={locale === 'sk' ? 'SK' : 'CZ'} countries={countries} />
    </CalculatorPage>
  );
}
