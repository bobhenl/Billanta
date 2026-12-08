import { countryPack, ukBankHolidays, type UkNation } from '@faktur/cz-compliance';
import { formatDates, upcomingDates } from '../format';
import type { CityCountryModule, CityFact } from '../types';

/**
 * United Kingdom: pages in English. VAT is UK-wide, so the local facts are
 * what differs between the four nations.
 *
 * - Bank holidays per nation: ukBankHolidays() in the GB pack, which follows
 *   https://www.gov.uk/bank-holidays.
 * - Income tax bands for a sole trader, 2026 to 2027 tax year (6 April 2026
 *   to 5 April 2027), checked 2026-12-08:
 *   Scotland https://www.gov.uk/scottish-income-tax,
 *   Wales https://www.gov.uk/welsh-income-tax (Welsh rates, currently equal
 *   to England's), England and Northern Ireland
 *   https://www.gov.uk/income-tax-rates. The fact disappears after
 *   TAX_YEAR_END until someone checks the next year's bands, so a stale year
 *   is never shown.
 * - Northern Ireland: goods traded with the EU need an XI VAT number on the
 *   documents (Windsor Framework),
 *   https://www.gov.uk/register-for-vat/selling-or-moving-goods-between-northern-ireland-and-the-eu
 */
const TAX_YEAR_END = '2027-04-05';
const INCOME_TAX: Readonly<Record<UkNation, { value: string; note: string; url: string; title: string }>> = {
  'GB-SCT': {
    value: 'Starter 19 %, basic 20 %, intermediate 21 %, higher 42 %, advanced 45 %, top 48 %',
    note: 'Scottish rates, set by the Scottish Parliament, for the 2026 to 2027 tax year. They apply to profits from self-employment as well.',
    title: 'GOV.UK – Scottish Income Tax',
    url: 'https://www.gov.uk/scottish-income-tax'
  },
  'GB-WLS': {
    value: 'Basic 20 %, higher 40 %, additional 45 %',
    note: 'Welsh rates, set by the Welsh Government, for the 2026 to 2027 tax year. They are the same as in England for now.',
    title: 'GOV.UK – Welsh Income Tax',
    url: 'https://www.gov.uk/welsh-income-tax'
  },
  'GB-ENG': {
    value: 'Basic 20 %, higher 40 %, additional 45 %',
    note: 'For the 2026 to 2027 tax year. Scotland has its own bands.',
    title: 'GOV.UK – Income Tax rates and Personal Allowances',
    url: 'https://www.gov.uk/income-tax-rates'
  },
  'GB-NIR': {
    value: 'Basic 20 %, higher 40 %, additional 45 %',
    note: 'For the 2026 to 2027 tax year, the same bands as in England.',
    title: 'GOV.UK – Income Tax rates and Personal Allowances',
    url: 'https://www.gov.uk/income-tax-rates'
  }
};

const NATIONS = new Set<string>(['GB-ENG', 'GB-WLS', 'GB-SCT', 'GB-NIR']);

export const gb: CityCountryModule = {
  country: 'GB',
  regionLabel: () => 'Nation',
  regionName: (city) => countryPack('GB')?.subdivisions?.find((s) => s.code === city.region)?.name ?? null,
  facts(city, { locale, today }) {
    if (!city.region || !NATIONS.has(city.region)) return [];
    const nation = city.region as UkNation;
    const facts: CityFact[] = [];

    const holidays = upcomingDates(today, (y) => ukBankHolidays(y, nation));
    if (holidays.length > 0) {
      facts.push({
        id: 'bank-holidays',
        scope: 'region',
        label: 'Bank holidays (next 12 months)',
        value: formatDates(holidays, locale),
        note: 'Banks are closed, so a payment due on one of these days usually arrives the next working day.',
        source: { title: 'GOV.UK – UK bank holidays', url: 'https://www.gov.uk/bank-holidays' }
      });
    }

    if (today <= TAX_YEAR_END) {
      const tax = INCOME_TAX[nation];
      facts.push({
        id: 'income-tax',
        scope: 'region',
        label: 'Income Tax bands for sole traders',
        value: tax.value,
        note: tax.note,
        source: { title: tax.title, url: tax.url }
      });
    }

    if (nation === 'GB-NIR') {
      facts.push({
        id: 'xi-vat',
        scope: 'region',
        label: 'Selling goods to the EU',
        value: 'An XI VAT number, used on the invoices and documents for those sales',
        note: 'Under the Windsor Framework, Northern Ireland businesses trading goods with the EU follow EU VAT rules for those goods.',
        source: {
          title: 'GOV.UK – Selling or moving goods between Northern Ireland and the EU',
          url: 'https://www.gov.uk/register-for-vat/selling-or-moving-goods-between-northern-ireland-and-the-eu'
        }
      });
    }
    return facts;
  }
};
