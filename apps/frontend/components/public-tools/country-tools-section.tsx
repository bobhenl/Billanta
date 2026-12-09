import { getTranslations } from 'next-intl/server';
import { CountryToolsPicker, type CountryToolsGroup } from '@/components/public-tools/country-tools-picker';
import { Link } from '@/i18n/navigation';
import { GUIDES, getCalculator, isPublishedIn } from '@/lib/public-tools';
import { countryName, countryToolGroups, getRateSource, type CountryToolLink } from '@/lib/country-tools';
import { landingPath } from '@/lib/country-links';
import { landingCountries } from '@/lib/open-countries';
import { pricingCountries } from '@/lib/pricing-caps';
import { GUIDE_SCOPE } from '@/lib/resource-scope';
import { taxLabel as packTaxLabel, type TaxPhrases } from '@/lib/tax-names';

/**
 * "Tools by country" block of the calculators hub: every page whose rules are
 * one country's, grouped under that country (the pack countries' VAT /
 * invoice / calendar pages, other central banks' rate lists, simplified
 * regimes, the Czech and Slovak guides), led by the country's /invoicing-in
 * overview when it has one, shown one country at a time (CountryToolsPicker).
 *
 * The national calculators are left out: the hub lists every calculator
 * above already, and the Czech ones showed twice. The guides that are about
 * one country's rules go into that country's group instead of the general
 * guides list. A Czech-only guide not published in this language links to
 * the Czech page, as the calculators do.
 */
export async function CountryToolsSection({ locale }: { locale: string }) {
  const t = await getTranslations('countryTools');
  const tools = await getTranslations('tools');
  const tHub = await getTranslations('countryHub');
  const euroArea = t('euroArea');
  const lang = locale === 'cs' || locale === 'sk' ? locale : 'en';
  const phrases = (await getTranslations()).raw('taxNames') as TaxPhrases;
  // The pack's own name for its tax, the one /invoicing-in/<cc> uses: GST in Australia, VAT (MWST) in
  // Switzerland, a descriptive name translated (lib/tax-names.ts). Not this language's word for VAT,
  // which reads as the Czech one.
  const taxLabel = (country: string) => packTaxLabel(country, lang, phrases) ?? tools('countryTools.hub.vat');
  const guideLinks = (country: string) =>
    GUIDES.filter((g) => GUIDE_SCOPE[g.slug] === country || (GUIDE_SCOPE[g.slug] === 'CZSK' && (country === 'CZ' || country === 'SK'))).map((g) => ({
      href: `/guides/${g.slug}`,
      label: tools(`guides.items.${g.key}.name`),
      czechOnly: !isPublishedIn(g, locale)
    }));
  const landings = landingCountries();
  const countries = new Set([...countryToolGroups().map((g) => g.country), 'CZ', 'SK']);
  const byCountry = new Map(countryToolGroups().map((g) => [g.country, g.links]));
  const groups: CountryToolsGroup[] = [...countries]
    .map((country) => {
      const own = (byCountry.get(country) ?? []).filter((l) => l.kind !== 'calculator');
      const links = [
        ...(landings.includes(country) ? [{ href: landingPath(country), label: label({ href: landingPath(country), kind: 'landing' }), czechOnly: false }] : []),
        ...own.map((l) => ({ href: l.href, label: l.kind === 'pack' && l.id === 'vat' ? taxLabel(country) : label(l), czechOnly: false })),
        ...guideLinks(country)
      ];
      return { country, name: countryName(locale, country, euroArea), links };
    })
    .filter((g) => g.links.length > 0)
    // By name in this language; the select opens on the visitor's own country.
    .sort((a, b) => a.name.localeCompare(b.name, locale));

  function label(l: CountryToolLink | { href: string; kind: 'landing' }): string {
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
  }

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
      <CountryToolsPicker
        groups={groups}
        defaultCountry={pricingCountries(locale).defaultCountry}
        labels={{ country: t('index.country'), choose: t('index.choose') }}
      />
    </div>
  );
}
