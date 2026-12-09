'use client';

import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { isLegacyCountry } from '@faktur/cz-compliance';
import { useMarketingCountry } from '@/components/marketing-country';
import { CountryInvoiceDetails } from '@/components/public-tools/country-sample-invoice';
import { CountryTemplatePage, CountryTemplatesHub } from '@/components/public-tools/country-templates';
import { intlLocale } from '@/i18n/locales';
import { Link } from '@/i18n/navigation';
import { buttonClass } from '@/lib/ui-classes';
import { countryTemplates } from '@/lib/country-templates';
import { cn } from '@/lib/utils';

const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * What the invoice templates show a visitor whose country's law they do not
 * follow (templateLawCountry), in place of the Czech or Slovak templates:
 * Slovakia and Czechia get the other language's templates, a pack country
 * its own sample invoice and rules from the pack. Rendered only by
 * CountryOnly's `otherwise`, so never in the server HTML.
 *
 * `hub` is the page heading of /invoice-templates (the pack sample follows
 * further down the hub, CountrySampleInvoice); `template` replaces the body
 * of one template page and so brings the sample itself. A country whose pack
 * gives it templates (lib/country-templates.ts) gets those instead, in its
 * own terms; `slug` and `czechName` say which Czech template the URL is.
 */
export function TemplatesElsewhere({
  law,
  variant,
  className,
  slug,
  czechName
}: {
  law: string;
  variant: 'hub' | 'template';
  className?: string;
  slug?: string;
  czechName?: string;
}) {
  const t = useTranslations('countryAware.templates');
  const locale = useLocale();
  const { country } = useMarketingCountry(law);
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => setToday(isoDay(new Date())), []);
  const name = new Intl.DisplayNames([intlLocale(locale)], { type: 'region' }).of(country) ?? country;
  const Heading = variant === 'hub' ? 'h1' : 'h2';
  const heading = cn('font-extrabold tracking-tight', variant === 'hub' ? 'max-w-3xl text-3xl sm:text-4xl' : 'text-2xl');

  if (isLegacyCountry(country)) {
    // Slovak templates live on /sk, Czech ones on /cs: the law follows the page language.
    const target = country === 'SK' ? 'sk' : 'cs';
    return (
      <div className={className}>
        <Heading className={heading}>{t('legacyTitle', { country: name })}</Heading>
        <p className="mt-3 max-w-2xl text-muted-foreground sm:text-lg">{t('legacyLead', { country: name })}</p>
        <Link href="/invoice-templates" locale={target} className={cn(buttonClass.primary, 'mt-5 px-5 py-2.5')}>
          {t('legacyCta', { country: name })}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    );
  }

  if (countryTemplates(country)?.length) {
    if (variant === 'hub') return <CountryTemplatesHub law={law} />;
    if (slug) return <CountryTemplatePage law={law} slug={slug} czechName={czechName ?? slug} />;
  }

  return (
    <div className={className}>
      <Heading className={heading}>{t('packTitle', { country: name })}</Heading>
      <p className="mt-3 max-w-2xl text-muted-foreground sm:text-lg">{t('packLead', { country: name })}</p>
      {variant === 'template' && today && (
        <div className="max-w-4xl">
          <CountryInvoiceDetails country={country} today={today} />
        </div>
      )}
    </div>
  );
}
