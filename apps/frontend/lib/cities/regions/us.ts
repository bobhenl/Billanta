import { countryPack, NO_STATE_SALES_TAX, US_ECONOMIC_NEXUS, US_STATES } from '@faktur/cz-compliance';
import { formatMoney, formatPercent } from '../format';
import type { CityCountryModule, CityFact } from '../types';

/**
 * United States: pages in English. Everything here is per state.
 *
 * - State sales tax rate and the economic-nexus threshold for remote
 *   sellers: from the US country pack (packages/cz-compliance/src/countries/us/sales-tax.ts),
 *   the same data the /invoicing-in/us page renders, with its own sources and
 *   caveats. County and city rates come on top and are not on file, so the
 *   page says the state rate is the floor, not the rate a customer pays.
 * - The state tax agency: from the Federation of Tax Administrators member
 *   list, https://taxadmin.org/fta-members/ (the directory USA.gov links to
 *   from https://www.usa.gov/state-taxes), checked 2026-12-08. California's
 *   FTA member is the Franchise Tax Board (income tax); sales tax there is the
 *   CDTFA, which the pack already cites, so that is the one listed.
 */
const AGENCIES: Readonly<Record<string, { name: string; url: string }>> = {
  'US-AL': { name: 'Alabama Department of Revenue', url: 'https://revenue.alabama.gov/' },
  'US-AK': { name: 'Alaska Department of Revenue', url: 'https://dor.alaska.gov/' },
  'US-AZ': { name: 'Arizona Department of Revenue', url: 'https://www.azdor.gov/' },
  'US-AR': { name: 'Arkansas Department of Finance and Administration', url: 'https://www.dfa.arkansas.gov/' },
  'US-CA': { name: 'California Department of Tax and Fee Administration (CDTFA)', url: 'https://www.cdtfa.ca.gov/' },
  'US-CO': { name: 'Colorado Department of Revenue', url: 'https://www.colorado.gov/tax' },
  'US-CT': { name: 'Connecticut Department of Revenue Services', url: 'https://portal.ct.gov/DRS' },
  'US-DE': { name: 'Delaware Division of Revenue', url: 'https://revenue.delaware.gov/' },
  'US-DC': { name: 'Office of the Chief Financial Officer, District of Columbia', url: 'https://cfo.dc.gov/' },
  'US-FL': { name: 'Florida Department of Revenue', url: 'https://floridarevenue.com/' },
  'US-GA': { name: 'Georgia Department of Revenue', url: 'https://dor.georgia.gov/' },
  'US-HI': { name: 'Hawaii Department of Taxation', url: 'https://tax.hawaii.gov/' },
  'US-ID': { name: 'Idaho State Tax Commission', url: 'https://tax.idaho.gov/' },
  'US-IL': { name: 'Illinois Department of Revenue', url: 'https://www2.illinois.gov/rev/' },
  'US-IN': { name: 'Indiana Department of Revenue', url: 'https://www.in.gov/dor/' },
  'US-IA': { name: 'Iowa Department of Revenue', url: 'https://tax.iowa.gov/' },
  'US-KS': { name: 'Kansas Department of Revenue', url: 'https://www.ksrevenue.org/' },
  'US-KY': { name: 'Kentucky Department of Revenue', url: 'https://revenue.ky.gov/' },
  'US-LA': { name: 'Louisiana Department of Revenue', url: 'https://revenue.louisiana.gov/' },
  'US-ME': { name: 'Maine Revenue Services', url: 'https://www.maine.gov/revenue/' },
  'US-MD': { name: 'Comptroller of Maryland', url: 'https://www.marylandtaxes.gov/' },
  'US-MA': { name: 'Massachusetts Department of Revenue', url: 'https://www.mass.gov/orgs/massachusetts-department-of-revenue' },
  'US-MI': { name: 'Michigan Department of Treasury', url: 'https://www.michigan.gov/treasury' },
  'US-MN': { name: 'Minnesota Department of Revenue', url: 'https://www.revenue.state.mn.us/' },
  'US-MS': { name: 'Mississippi Department of Revenue', url: 'https://dor.ms.gov/' },
  'US-MO': { name: 'Missouri Department of Revenue', url: 'https://dor.mo.gov/' },
  'US-MT': { name: 'Montana Department of Revenue', url: 'https://mtrevenue.gov/' },
  'US-NE': { name: 'Nebraska Department of Revenue', url: 'https://revenue.nebraska.gov/' },
  'US-NV': { name: 'Nevada Department of Taxation', url: 'https://tax.nv.gov/' },
  'US-NH': { name: 'New Hampshire Department of Revenue Administration', url: 'https://revenue.nh.gov/' },
  'US-NJ': { name: 'New Jersey Division of Taxation', url: 'https://www.state.nj.us/treasury/taxation/' },
  'US-NM': { name: 'New Mexico Taxation and Revenue Department', url: 'https://tax.newmexico.gov/' },
  'US-NY': { name: 'New York State Department of Taxation and Finance', url: 'https://tax.ny.gov/' },
  'US-NC': { name: 'North Carolina Department of Revenue', url: 'https://www.ncdor.gov/' },
  'US-ND': { name: 'North Dakota Office of State Tax Commissioner', url: 'https://www.nd.gov/tax/' },
  'US-OH': { name: 'Ohio Department of Taxation', url: 'https://tax.ohio.gov/' },
  'US-OK': { name: 'Oklahoma Tax Commission', url: 'https://www.ok.gov/tax' },
  'US-OR': { name: 'Oregon Department of Revenue', url: 'https://www.oregon.gov/DOR/Pages/index.aspx' },
  'US-PA': { name: 'Pennsylvania Department of Revenue', url: 'https://www.revenue.pa.gov/Pages/default.aspx' },
  'US-RI': { name: 'Rhode Island Division of Taxation', url: 'https://www.tax.ri.gov/' },
  'US-SC': { name: 'South Carolina Department of Revenue', url: 'https://dor.sc.gov/' },
  'US-SD': { name: 'South Dakota Department of Revenue', url: 'https://dor.sd.gov/' },
  'US-TN': { name: 'Tennessee Department of Revenue', url: 'https://www.tn.gov/revenue/' },
  'US-TX': { name: 'Texas Comptroller of Public Accounts', url: 'https://comptroller.texas.gov/' },
  'US-UT': { name: 'Utah State Tax Commission', url: 'https://tax.utah.gov/' },
  'US-VT': { name: 'Vermont Department of Taxes', url: 'https://tax.vermont.gov/' },
  'US-VA': { name: 'Virginia Department of Taxation', url: 'https://tax.virginia.gov/' },
  'US-WA': { name: 'Washington State Department of Revenue', url: 'https://dor.wa.gov/' },
  'US-WV': { name: 'West Virginia Tax Division', url: 'https://tax.wv.gov/Pages/default.aspx' },
  'US-WI': { name: 'Wisconsin Department of Revenue', url: 'https://www.revenue.wi.gov/' },
  'US-WY': { name: 'Wyoming Department of Revenue', url: 'http://revenue.wyo.gov/' }
};

const FTA_SOURCE = { title: 'Federation of Tax Administrators – member agencies', url: 'https://taxadmin.org/fta-members/' };

/** The state's current rate set from the pack (the last one in force today). */
function stateRate(state: string, today: string) {
  const sets = countryPack('US')?.indirectTax.rateSets.filter((s) => s.subdivision === state && s.validFrom <= today) ?? [];
  return sets.at(-1)?.rates[0];
}

export const us: CityCountryModule = {
  country: 'US',
  regionLabel: () => 'State',
  regionName: (city) => US_STATES.find((s) => s.code === city.region)?.name ?? null,
  facts(city, { locale, today }) {
    const state = city.region;
    if (!state) return [];
    const facts: CityFact[] = [];
    const rate = stateRate(state, today);
    if (rate) {
      // appliesTo reads "State rate; <note>" in the pack.
      const detail = rate.appliesTo?.replace(/^State rate; /, '') ?? '';
      facts.push({
        id: 'state-rate',
        scope: 'region',
        label: 'State sales tax rate',
        value: NO_STATE_SALES_TAX.has(state) ? 'None' : formatPercent(rate.rate, locale),
        note: `${detail.charAt(0).toUpperCase()}${detail.slice(1)}. County and city rates are not included.`
      });
    }
    const nexus = US_ECONOMIC_NEXUS.find((r) => r.subdivision === state);
    if (nexus && nexus.sales != null) {
      const sales = formatMoney(nexus.sales, 'USD', locale);
      const value =
        nexus.transactions == null
          ? `${sales} in sales`
          : `${sales} in sales ${nexus.combine === 'and' ? 'and' : 'or'} ${nexus.transactions} transactions`;
      facts.push({
        id: 'nexus',
        scope: 'region',
        label: 'Remote seller registration threshold (economic nexus)',
        value,
        note: nexus.measures ? `Counts ${nexus.measures}.` : undefined,
        source: nexus.source
      });
    }
    const agency = AGENCIES[state];
    if (agency) {
      facts.push({ id: 'agency', scope: 'region', label: 'State tax agency', value: agency.name, source: { title: FTA_SOURCE.title, url: agency.url } });
    }
    return facts;
  }
};
