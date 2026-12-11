import type { Metadata } from 'next';
import { Check } from 'lucide-react';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { CZ_TAX_YEAR_LIST, OSVC_PARAM_YEARS, flatTaxYearTotal } from '@faktur/cz-compliance';
import { CalculatorPage, calculatorMetadata } from '@/components/public-tools/calculator-page';
import { FlatTaxCalculator } from '@/components/public-tools/flat-tax-calculator';
import { MyNumbersLink } from '@/components/public-tools/my-numbers-link';
import { toolFaq } from '@/components/public-tools/tool-faq';
import { getCalculator, inAppCalculatorPath, isPublishedIn } from '@/lib/public-tools';

const SLUG = 'flat-tax';
type Params = { locale: string };

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale } = await params;
  return calculatorMetadata(SLUG, locale);
}

export default async function FlatTaxPage({ params }: { params: Promise<Params> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  // sk: the Czech-rules notice only. (The sk catalog still has the body: the
  // in-app copy of this calculator runs in every UI language.)
  if (!isPublishedIn(getCalculator(SLUG)!, locale)) return <CalculatorPage slug={SLUG} locale={locale}>{null}</CalculatorPage>;
  const t = await getTranslations('tools');
  // Only years with both the paušální daň bands and OSVČ parameters to compare against.
  const years = CZ_TAX_YEAR_LIST.filter((y) => OSVC_PARAM_YEARS.includes(y));
  const conditions = t.raw('calculators.items.flatTax.conditions') as string[];
  // The bands of this year (or the newest the calculator has), as finally settled: the yearly total over
  // twelve, so a retroactive cut (band 1 in 2026) shows the amount that counts, not the one paid in January.
  const format = await getFormatter();
  const thisYear = new Date().getFullYear();
  const year = years.includes(thisYear) ? thisYear : years[years.length - 1];
  const band = (b: 1 | 2 | 3) => format.number(Math.round(flatTaxYearTotal(year!, b)! / 12), { style: 'currency', currency: 'CZK', maximumFractionDigits: 0 });
  const faq = await toolFaq('flatTax', year ? { year, band1: band(1), band2: band(2), band3: band(3) } : {}, (id) => !!year || id !== 'amount');
  return (
    <CalculatorPage
      slug={SLUG}
      locale={locale}
      faq={faq}
      validity={years.length ? t('common.validFor', { year: years.join(', ') }) : undefined}
      after={
        <div className="max-w-3xl">
          <h2 className="text-xl font-semibold">{t('calculators.items.flatTax.conditionsTitle')}</h2>
          <ul className="mt-4 space-y-3">
            {conditions.map((c) => (
              <li key={c} className="flex gap-3 text-sm leading-relaxed">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                {c}
              </li>
            ))}
          </ul>
        </div>
      }
    >
      <MyNumbersLink href={inAppCalculatorPath(SLUG)!} />
      <FlatTaxCalculator years={years} />
    </CalculatorPage>
  );
}
