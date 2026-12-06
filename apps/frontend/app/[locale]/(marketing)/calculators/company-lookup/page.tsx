import type { Metadata } from 'next';
import { CalculatorPage, calculatorMetadata } from '@/components/public-tools/calculator-page';
import { CompanyLookup } from '@/components/public-tools/company-lookup';
import { LookupCoverage } from '@/components/public-tools/country-tool-parts';

const SLUG = 'company-lookup';
type Params = { locale: string };

// The coverage table lists the countries switched on at run time (EXTRA_COUNTRIES).
export const revalidate = 3600;

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale } = await params;
  return calculatorMetadata(SLUG, locale);
}

export default async function CompanyLookupPage({ params }: { params: Promise<Params> }) {
  const { locale } = await params;
  return (
    <CalculatorPage slug={SLUG} locale={locale} disclaimer={false} cta="invoice" after={<LookupCoverage locale={locale} />}>
      <CompanyLookup />
    </CalculatorPage>
  );
}
