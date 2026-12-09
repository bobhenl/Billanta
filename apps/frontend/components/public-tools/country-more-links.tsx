import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { labelledCountryLinks, type LabelledCountryLink } from '@/lib/country-links';
import { countryInText } from '@/lib/tool-countries';

/**
 * "More about <country>": plain, server-rendered links between the public
 * pages of one pack country (lib/country-links.ts), minus the page it sits
 * on, plus any `extra` links of the caller (the country page adds its
 * competitor comparison). Nothing when there is no other page to point at.
 */
export async function CountryMoreLinks({ code, locale, current, extra = [] }: { code: string; locale: string; current: string; extra?: LabelledCountryLink[] }) {
  const links = [...(await labelledCountryLinks(code, locale)), ...extra].filter((l) => l.href !== current);
  if (links.length === 0) return null;
  const t = await getTranslations('countryLanding.more');
  return (
    <nav aria-labelledby={`more-${code}`} className="max-w-3xl">
      <h2 id={`more-${code}`} className="text-xl font-semibold">
        {t('title', { country: countryInText(code, locale) })}
      </h2>
      <ul className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="font-medium text-primary hover:underline">
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
