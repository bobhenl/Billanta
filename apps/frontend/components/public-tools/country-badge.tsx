import { MapPin } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { countryName } from '@/lib/country-tools';

/**
 * "Rules of: Czechia" pill above a tool's heading, so a visitor from
 * another country sees at once whose law the numbers follow. Text, not a
 * flag: flags are emoji on most systems and render inconsistently.
 */
export async function CountryBadge({ country }: { country: string }) {
  const t = await getTranslations('countryTools');
  const locale = await getLocale();
  return (
    <p className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">
      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
      {t('badge', { country: countryName(locale, country, t('euroArea')) })}
    </p>
  );
}
