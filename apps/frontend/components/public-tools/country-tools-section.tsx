import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { getCalculator, isPublishedIn } from '@/lib/public-tools';
import { countryName, countryToolGroups, getRateSource } from '@/lib/country-tools';

/**
 * "By country" block of the calculators hub: every tool whose rules are one
 * country's, grouped under that country (Czech tools, other central banks'
 * rate lists, simplified regimes). A Czech-only calculator that is not
 * published in this language links to the Czech page, as in the main list.
 */
export async function CountryToolsSection({ locale }: { locale: string }) {
  const t = await getTranslations('countryTools');
  const tools = await getTranslations('tools');
  const euroArea = t('euroArea');
  const groups = countryToolGroups()
    .map((g) => ({ ...g, name: countryName(locale, g.country, euroArea) }))
    // Czechia first (the home market), then alphabetically in this language.
    .sort((a, b) => (a.country === 'CZ' ? -1 : b.country === 'CZ' ? 1 : a.name.localeCompare(b.name, locale)));

  return (
    <div className="mt-12">
      <h2 className="text-xl font-semibold">{t('index.title')}</h2>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{t('index.lead')}</p>
      <div className="mt-5 grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
        {groups.map((g) => (
          <section key={g.country}>
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{g.name}</h3>
            <ul className="mt-2 space-y-1.5">
              {g.links.map((l) => {
                const cls = 'text-sm font-medium hover:text-primary hover:underline';
                if (l.kind === 'calculator') {
                  const c = getCalculator(l.id)!;
                  const own = isPublishedIn(c, locale);
                  return (
                    <li key={l.href}>
                      <Link href={l.href} {...(own ? {} : { locale: 'cs', hrefLang: 'cs' })} className={cls}>
                        {tools(`calculators.items.${c.key}.name`)}
                      </Link>
                    </li>
                  );
                }
                const label = l.kind === 'rates' ? t('rates.name', { bank: getRateSource(l.id)!.short }) : t(`regimes.${l.id}.name`);
                return (
                  <li key={l.href}>
                    <Link href={l.href} className={cls}>
                      {label}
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
