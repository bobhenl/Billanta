import { countryPack } from '@faktur/cz-compliance';
import { formatDates, upcomingDates } from '../format';
import type { CityCountryModule, CityFact, ForeignCity } from '../types';

/**
 * Switzerland: each city in the language of its canton – French in the
 * Romandie (GE, VD, NE, JU), Italian in Ticino, German elsewhere. A Geneva
 * page in German would read like a foreign site to the people it is for.
 *
 * Canton: the cantonal tax administration (direct taxes are assessed by the
 * canton; MWST is federal, ESTV), linked from the ESTV list "Externe
 * Steuerinformationen", https://www.estv.admin.ch/de/externe-steuerinformationen,
 * checked 2026-12-08, with each authority's own page opened to confirm its
 * name and the current URL.
 *
 * Holidays: the canton's own public holidays from the country pack
 * (packages/cz-compliance/src/countries/ch/holidays.ts, after the Bundesamt
 * für Justiz list). They stop time limits (Art. 20 Abs. 3 VwVG), so a MWST
 * payment due on one moves to the next working day.
 */
const FRENCH = new Set(['CH-GE', 'CH-VD', 'CH-NE', 'CH-JU']);

const HOLIDAY_SOURCE = {
  title: 'Bundesamt für Justiz – Gesetzliche Feiertage in der Schweiz',
  url: 'https://www.bj.admin.ch/dam/de/sd-web/MW4dthCLc4Nv/kant-feiertage.pdf'
};

/** Only the cantons that have a city on file; add more from the ESTV list with the city. */
const TAX_OFFICES: Readonly<Record<string, { name: string; url: string }>> = {
  'CH-ZH': { name: 'Kantonales Steueramt Zürich', url: 'https://www.zh.ch/de/steuern-finanzen/steuern.html' },
  'CH-BE': { name: 'Steuerverwaltung des Kantons Bern', url: 'https://www.sv.fin.be.ch/de/start.html' },
  'CH-BS': { name: 'Steuerverwaltung des Kantons Basel-Stadt', url: 'https://www.bs.ch/fd/steuerverwaltung' },
  'CH-GE': { name: 'Administration fiscale cantonale', url: 'https://www.ge.ch/organisation/administration-fiscale-cantonale' },
  'CH-VD': { name: 'Administration cantonale des impôts', url: 'https://www.vd.ch/etat-droit-finances/impots' }
};

const TEXT = {
  de: {
    region: 'Kanton',
    office: 'Kantonale Steuerverwaltung',
    officeNote: 'Veranlagt die Einkommens- und Gewinnsteuer. Die MWST ist Sache der Eidgenössischen Steuerverwaltung (ESTV).',
    holidays: 'Feiertage im Kanton (nächste 12 Monate)',
    holidaysNote: 'Zusätzlich zu Neujahr, Auffahrt, 1. August und Weihnachten. Fällt eine Frist auf einen dieser Tage, endet sie am nächsten Werktag.'
  },
  fr: {
    region: 'Canton',
    office: 'Administration fiscale du canton',
    officeNote: 'Elle taxe l’impôt sur le revenu et sur le bénéfice. La TVA relève de l’Administration fédérale des contributions (AFC).',
    holidays: 'Jours fériés du canton (12 prochains mois)',
    holidaysNote: 'En plus du Nouvel An, de l’Ascension, du 1er août et de Noël. Un délai qui tombe sur l’un de ces jours expire le jour ouvrable suivant.'
  }
} as const;

const text = (locale: string) => (locale === 'fr' ? TEXT.fr : TEXT.de);

function cantonLocale(city: ForeignCity): string {
  if (city.region && FRENCH.has(city.region)) return 'fr';
  if (city.region === 'CH-TI') return 'it';
  return 'de';
}

export const ch: CityCountryModule = {
  country: 'CH',
  locale: cantonLocale,
  regionLabel: (locale) => text(locale).region,
  regionName: (city) => countryPack('CH')?.holidayRegions?.find((s) => s.code === city.region)?.name ?? null,
  facts(city, { locale, today }) {
    const t = text(locale);
    const facts: CityFact[] = [];
    const office = city.region ? TAX_OFFICES[city.region] : undefined;
    if (office) {
      facts.push({ id: 'tax-office', scope: 'region', label: t.office, value: office.name, note: t.officeNote, source: { title: office.name, url: office.url } });
    }
    const pack = countryPack('CH');
    const canton = city.region;
    if (pack && canton) {
      const own = upcomingDates(today, (y) => {
        const federal = new Set(pack.holidays(y));
        return pack.holidays(y, canton).filter((d) => !federal.has(d));
      });
      if (own.length > 0) {
        facts.push({ id: 'canton-holidays', scope: 'region', label: t.holidays, value: formatDates(own, locale), note: t.holidaysNote, source: HOLIDAY_SOURCE });
      }
    }
    return facts;
  }
};
