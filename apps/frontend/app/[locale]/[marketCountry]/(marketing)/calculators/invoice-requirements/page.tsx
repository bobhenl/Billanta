import type { Metadata } from 'next';
import { CalculatorPage, calculatorMetadata } from '@/components/public-tools/calculator-page';
import { CountrySuggestion, CountrySwitchLinks } from '@/components/public-tools/country-tool-parts';
import { InvoiceRequirementsChecker } from '@/components/public-tools/invoice-requirements-checker';
import { countryOptions } from '@/lib/tool-countries';

const SLUG = 'invoice-requirements';
type Params = { locale: string };

// The country picker lists the countries switched on at run time (EXTRA_COUNTRIES).
export const revalidate = 3600;

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale } = await params;
  return calculatorMetadata(SLUG, locale);
}

export default async function InvoiceRequirementsPage({ params }: { params: Promise<Params> }) {
  const { locale } = await params;
  return (
    <CalculatorPage
      slug={SLUG}
      locale={locale}
      disclaimer={false}
      cta="invoice"
      ctaFirst
      ctaTemplates
      after={<CountrySwitchLinks tool={SLUG} locale={locale} current={locale === 'sk' ? 'SK' : 'CZ'} />}
    >
      <CountrySuggestion tool={SLUG} locale={locale} />
      <InvoiceRequirementsChecker defaultCountry={locale === 'sk' ? 'SK' : 'CZ'} countries={countryOptions(SLUG, locale, true)} />
    </CalculatorPage>
  );
}
