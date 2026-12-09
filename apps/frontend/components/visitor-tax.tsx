'use client';

import { useTranslations } from 'next-intl';
import { useMarketingCountry } from '@/components/marketing-country';
import { visitorTaxName } from '@/lib/visitor-tax';

/**
 * A `countryAware` message with `{tax}` set to the visitor's sales tax
 * ("GST", "Sales tax") from their country pack. `today` comes from the
 * server, so the first HTML already has the name and hydration agrees.
 */
export function VisitorTax({ k, defaultCountry, today }: { k: string; defaultCountry: string; today: string }) {
  const t = useTranslations('countryAware');
  const { country } = useMarketingCountry(defaultCountry);
  return <>{t(k as never, { tax: visitorTaxName(country, today) } as never)}</>;
}
