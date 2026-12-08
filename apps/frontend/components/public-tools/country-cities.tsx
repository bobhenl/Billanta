import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { cityLocale, cityPath, isIndexedForeignCity, servedCitiesOf } from '@/lib/cities/foreign-cities';
import { landingCountries } from '@/lib/open-countries';

/** How many city links show before the rest folds into a <details>. */
const VISIBLE = 24;

/**
 * The served city pages of one country, as a compact list on its
 * /invoicing-in/<cc> page: the indexed ones first, then by population. Each
 * link goes to the city's own language (lib/cities/locales.ts), so it never
 * points at a redirect. Nothing when the country has no city pages.
 */
export async function CountryCities({ code, country }: { code: string; country: string }) {
  const open = landingCountries();
  const cities = servedCitiesOf(code, open);
  if (cities.length === 0) return null;
  const indexed = new Set(cities.filter((c) => isIndexedForeignCity(c, open)).map((c) => c.id));
  const sorted = [...cities].sort((a, b) => Number(indexed.has(b.id)) - Number(indexed.has(a.id)) || b.pop - a.pop);
  const t = await getTranslations('foreignCityPages');
  const list = (items: typeof sorted) => (
    <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
      {items.map((c) => (
        <li key={c.id}>
          <Link href={cityPath(c)} locale={cityLocale(c)!} className="font-medium text-primary hover:underline">
            {c.name}
          </Link>
        </li>
      ))}
    </ul>
  );
  const rest = sorted.slice(VISIBLE);
  return (
    <section>
      <h2 className="mt-12 text-xl font-bold tracking-tight">{t('citiesTitle', { country })}</h2>
      {list(sorted.slice(0, VISIBLE))}
      {rest.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm text-muted-foreground">{t('citiesMore', { n: rest.length })}</summary>
          {list(rest)}
        </details>
      )}
    </section>
  );
}
