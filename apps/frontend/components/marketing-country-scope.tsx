'use client';

import { ArrowRight, MapPin } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useMarketingCountry } from '@/components/marketing-country';
import { Link } from '@/i18n/navigation';
import { intlLocale } from '@/i18n/locales';
import { cn } from '@/lib/utils';

/**
 * Notes for the public pages whose content is Czech or Slovak by nature
 * (templates under Czech law, the CZ comparison). Feature pages swap their
 * copy per country instead (components/feature-country.tsx). These pages
 * stay as they are; a visitor whose country (the header picker, else the CDN
 * guess) is outside them is told so instead of reading it as their own.
 * Server HTML renders the locale's default country like the homepage, so a
 * Czech page ships without the note and a crawler sees what a Czech visitor sees.
 */

function useNames() {
  const locale = useLocale();
  const intl = intlLocale(locale);
  const names = new Intl.DisplayNames([intl], { type: 'region' });
  const name = (code: string) => names.of(code) ?? code;
  return { name };
}

const noteClass = 'flex gap-2.5 rounded-xl border border-primary/30 bg-primary/5 p-3.5 text-sm leading-relaxed';

function Note({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn(noteClass, className)} role="note">
      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** /compare and the homepage teaser compare the apps and prices of one market (lib/competitors.ts). */
export function CompareCountryNote({ defaultCountry, market, className }: { defaultCountry: string; market: string; className?: string }) {
  const t = useTranslations('marketing.countryScope');
  const { country } = useMarketingCountry(defaultCountry);
  const { name } = useNames();
  if (country === market) return null;
  return (
    <Note className={className}>
      {t('compare', { market: name(market), country: name(country) })}{' '}
      <Link href="/pricing" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
        {t('compareLink', { country: name(country) })}
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    </Note>
  );
}

/** The invoice templates follow one country's law (templateLawCountry); the guest editor knows the visitor's. */
export function TemplatesCountryNote({ defaultCountry, law, className }: { defaultCountry: string; law: string; className?: string }) {
  const t = useTranslations('marketing.countryScope');
  const { country } = useMarketingCountry(defaultCountry);
  const { name } = useNames();
  if (country === law) return null;
  return (
    <Note className={className}>
      {t('templates', { law: name(law), country: name(country) })}{' '}
      <Link href={`/create-invoice?country=${country}`} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
        {t('templatesLink', { country: name(country) })}
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    </Note>
  );
}
