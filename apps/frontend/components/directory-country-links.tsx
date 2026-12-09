import { MapPin } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { SectionName } from '@/components/directory-country';
import { Link } from '@/i18n/navigation';
import { intlLocale } from '@/i18n/locales';
import { sectionList } from '@/lib/directory-country';
import { pricingCountries } from '@/lib/pricing-caps';

/**
 * Names of the country sections for `locale`: Czechia and Slovakia as one
 * ("Czechia and Slovakia"), every other open country by its own name.
 */
export async function directorySections(locale: string): Promise<{ sections: string[]; names: Record<string, string>; open: string[] }> {
  const t = await getTranslations({ locale, namespace: 'directoryCountry' });
  const { countries: open } = pricingCountries(locale);
  const display = new Intl.DisplayNames([intlLocale(locale)], { type: 'region' });
  const names: Record<string, string> = Object.fromEntries(open.map((c) => [c, display.of(c) ?? c]));
  names.CZ = t('home', { cz: display.of('CZ') ?? 'CZ', sk: display.of('SK') ?? 'SK' });
  return { sections: sectionList(open, names, locale), names, open };
}

/**
 * "Showing: Germany" plus a plain link to every open country
 * (`?country=XX`), so crawlers and visitors without JavaScript reach each
 * country's listings. The links live in a `<details>`, closed by default.
 */
export async function DirectoryCountryLinks({
  path,
  defaultCountry,
  chosen,
  sections,
  names,
  counts
}: {
  path: string;
  defaultCountry: string;
  chosen?: string;
  sections: string[];
  names: Record<string, string>;
  counts: Readonly<Record<string, number>>;
}) {
  const t = await getTranslations('directoryCountry');
  return (
    <div className="mt-6 flex flex-wrap items-start gap-x-4 gap-y-2 text-sm">
      <p className="inline-flex items-center gap-1.5 font-semibold">
        <MapPin className="h-4 w-4 text-primary" aria-hidden="true" />
        {t('showing')} <SectionName defaultCountry={defaultCountry} chosen={chosen} names={names} />
      </p>
      <details className="group min-w-0 flex-1">
        <summary className="cursor-pointer list-none font-semibold text-primary hover:underline [&::-webkit-details-marker]:hidden">{t('others')}</summary>
        <ul aria-label={t('label')} className="mt-3 flex flex-wrap gap-1.5">
          {sections.map((code) => (
            <li key={code}>
              <Link
                href={{ pathname: path, query: { country: code } }}
                aria-current={chosen === code ? 'page' : undefined}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-xs hover:border-primary hover:text-primary aria-[current=page]:border-primary aria-[current=page]:text-primary"
              >
                {names[code] ?? code}
                {counts[code] ? <span className="text-muted-foreground">{counts[code]}</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
