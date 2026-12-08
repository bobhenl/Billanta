import { countryPack } from '@faktur/cz-compliance';
import { formatPercent } from '../format';
import type { CityCountryModule, CityFact } from '../types';

/**
 * Canada: pages in English. Québec is not open (the data file already drops
 * it), so French never comes up here.
 *
 * Sales tax per province comes from the CA country pack
 * (packages/cz-compliance/src/countries/ca/index.ts), which cites the CRA
 * rate table and each province's PST/RST page. Who collects what follows the
 * same sources: HST is one federal-provincial tax filed with the CRA; BC, SK
 * and MB run their own PST/RST next to the GST; AB and the territories have
 * no provincial sales tax.
 */
const CRA_RATES = {
  title: 'CRA – GST/HST rates by province',
  url: 'https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses/charge-collect-which-rate/calculator.html'
};
const PROVINCIAL: Readonly<Record<string, { tax: string; agency: string; source: { title: string; url: string } }>> = {
  'CA-BC': {
    tax: 'PST',
    agency: 'BC Ministry of Finance',
    source: { title: 'BC – Provincial sales tax', url: 'https://www2.gov.bc.ca/gov/content/taxes/sales-taxes/pst' }
  },
  'CA-SK': {
    tax: 'PST',
    agency: 'Saskatchewan Ministry of Finance',
    source: {
      title: 'Saskatchewan – Provincial sales tax',
      url: 'https://www.saskatchewan.ca/business/taxes-licensing-and-reporting/provincial-taxes-policies-and-bulletins/provincial-sales-tax'
    }
  },
  'CA-MB': {
    tax: 'RST',
    agency: 'Manitoba Finance',
    source: { title: 'Manitoba – Retail sales tax', url: 'https://www.gov.mb.ca/finance/taxation/taxes/retail.html' }
  }
};

function provincialRate(province: string, today: string) {
  const sets = countryPack('CA')?.indirectTax.rateSets.filter((s) => s.subdivision === province && s.validFrom <= today) ?? [];
  return sets.sort((a, b) => a.validFrom.localeCompare(b.validFrom)).at(-1)?.rates[0];
}

export const ca: CityCountryModule = {
  country: 'CA',
  regionLabel: () => 'Province or territory',
  regionName: (city) => countryPack('CA')?.subdivisions?.find((s) => s.code === city.region)?.name ?? null,
  facts(city, { locale, today }) {
    const province = city.region;
    if (!province || province === 'CA-QC') return [];
    const rate = provincialRate(province, today);
    const pct = (r: number) => formatPercent(r, locale);
    const prov = PROVINCIAL[province];
    const isHst = rate?.appliesTo?.startsWith('HST') ?? false;
    const facts: CityFact[] = [];

    facts.push({
      id: 'sales-tax',
      scope: 'region',
      label: 'Sales tax on a standard-rated sale',
      value: isHst
        ? `${pct(rate!.rate)} HST`
        : rate && prov
          ? `${pct(5)} GST + ${pct(rate.rate)} ${prov.tax}`
          : `${pct(5)} GST, no provincial sales tax`,
      note: rate?.appliesTo,
      source: CRA_RATES
    });

    facts.push({
      id: 'who-collects',
      scope: 'region',
      label: 'Where you register and file',
      value: isHst
        ? 'Canada Revenue Agency, one HST return for the federal and provincial part'
        : prov
          ? `Canada Revenue Agency for the GST, ${prov.agency} for the ${prov.tax}, as separate registrations`
          : 'Canada Revenue Agency for the GST only',
      source: prov?.source ?? CRA_RATES
    });
    return facts;
  }
};
