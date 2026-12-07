import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { getCalculator, isPublishedIn } from '@/lib/public-tools';
import { countryName, countryToolGroups, getRateSource, type CountryToolLink } from '@/lib/country-tools';
import { landingPath } from '@/lib/country-links';
import { landingCountries } from '@/lib/open-countries';

/**
 * "By country" block of the calculators hub: every tool whose rules are one
 * country's, grouped under that country (national calculators, the pack
 * countries' VAT / invoice / calendar pages, other central banks' rate
 * lists, simplified regimes), led by the country's /invoicing-in overview
 * when it has one. A Czech-only calculator that is not published
 * in this language links to the Czech page, as in the main list.
 */
export async function CountryToolsSection({ locale }: { locale: string }) {
  const t = await getTranslations('countryTools');
  const tools = await getTranslations('tools');
  const tHub = await getTranslations('countryHub');
  const euroArea = t('euroArea');
  // CZ and SK first (the home markets), then alphabetically in this language.
  const rank = (code: string) => (code === 'CZ' ? 0 : code === 'SK' ? 1 : 2);
  const landings = landingCountries();
  const groups = countryToolGroups()
    .map((g) => ({
      ...g,
      links: landings.includes(g.country) ? [{ href: landingPath(g.country), kind: 'landing' as const }, ...g.links] : g.links,
      name: countryName(locale, g.country, euroArea)
    }))
    .sort((a, b) => rank(a.country) - rank(b.country) || a.name.localeCompare(b.name, locale));

  const label = (l: CountryToolLink | { href: string; kind: 'landing' }) => {
    switch (l.kind) {
      case 'landing':
        return tools('countryTools.hub.landing');
      case 'calculator':
        return tools(`calculators.items.${getCalculator(l.id)!.key}.name`);
      case 'pack':
        return tools(`countryTools.hub.${l.id}`);
      case 'rates':
        return t('rates.name', { bank: getRateSource(l.id)!.short });
      case 'regime':
        return t(`regimes.${l.id}.name`);
    }
  };

  return (
    <div className="mt-12">
      <h2 className="text-xl font-semibold">{t('index.title')}</h2>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{t('index.lead')}</p>
      {landings.length > 0 && (
        <p className="mt-2 text-sm">
          <Link href="/invoicing-in" className="font-semibold text-primary hover:underline">
            {tHub('title')} →
          </Link>
        </p>
      )}
      <div className="mt-5 grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
        {groups.map((g) => (
          <section key={g.country}>
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{g.name}</h3>
            <ul className="mt-2 space-y-1.5">
              {g.links.map((l) => {
                const czechOnly = l.kind === 'calculator' && !isPublishedIn(getCalculator(l.id)!, locale);
                return (
                  <li key={l.href}>
                    <Link
                      href={l.href}
                      {...(czechOnly ? { locale: 'cs', hrefLang: 'cs' } : {})}
                      className="text-sm font-medium hover:text-primary hover:underline"
                    >
                      {label(l)}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
