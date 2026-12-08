import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { countryLinks, type CountryLink } from '@/lib/country-links';
import { getRateSource } from '@/lib/country-tools';
import { countryInText } from '@/lib/tool-countries';

/**
 * "More about <country>": plain, server-rendered links between the public
 * pages of one pack country (lib/country-links.ts), minus the page it sits
 * on. Nothing when there is no other page to point at.
 */
export async function CountryMoreLinks({ code, locale, current }: { code: string; locale: string; current: string }) {
  // The CZ / SK national calculators have their own hub and language rules (some are Czech-only); this block is for pack countries.
  const links = countryLinks(code).filter((l): l is Exclude<CountryLink, { kind: 'calculator' }> => l.kind !== 'calculator' && l.href !== current);
  if (links.length === 0) return null;
  const t = await getTranslations();
  // Every label below puts the name after a preposition ("More about the United States").
  const country = countryInText(code, locale);
  const label = (l: (typeof links)[number]) => {
    switch (l.kind) {
      case 'landing':
        return t('countryLanding.title', { country });
      case 'crypto':
        return t('tools.guides.items.cryptoTax.country.title', { country });
      case 'pack':
        return t(`countryLanding.more.${l.id}`, { country });
      case 'rates':
        return t('countryTools.rates.name', { bank: getRateSource(l.id)!.short });
      case 'regime':
        return t(`countryTools.regimes.${l.id}.name`);
    }
  };
  return (
    <nav aria-labelledby={`more-${code}`} className="max-w-3xl">
      <h2 id={`more-${code}`} className="text-xl font-semibold">
        {t('countryLanding.more.title', { country })}
      </h2>
      <ul className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="font-medium text-primary hover:underline">
              {label(l)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
