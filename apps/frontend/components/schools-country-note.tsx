'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { intlLocale } from '@/i18n/locales';
import { useOpenCountries } from '@/lib/use-open-countries';

/**
 * The lessons are written around Czech and Slovak law. When this deployment
 * opened other countries (EXTRA_COUNTRIES), say that the demo has companies
 * from them too, so a class elsewhere can practise in its own currency and
 * tax rates. Nothing while no other country is open.
 */
export function SchoolsCountryNote() {
  const t = useTranslations('schools');
  const locale = useLocale();
  const { open } = useOpenCountries();
  if (!open.length) return null;
  const names = new Intl.DisplayNames([intlLocale(locale)], { type: 'region' });
  const list = new Intl.ListFormat(intlLocale(locale), { type: 'conjunction' }).format(open.map((c) => names.of(c) ?? c));
  return (
    <p className="mt-4 max-w-3xl text-sm text-muted-foreground">
      {t('otherCountries', { countries: list })}{' '}
      <Link href="/demo" className="font-semibold text-primary hover:underline">
        {t('otherCountriesLink')}
      </Link>
    </p>
  );
}
