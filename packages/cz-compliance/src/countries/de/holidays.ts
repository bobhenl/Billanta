import type { Subdivision } from '../types.js';
import { easterOffset, ymd } from './dates.js';

export const GERMAN_LAENDER: readonly Subdivision[] = [
  { code: 'DE-BW', name: 'Baden-Württemberg' },
  { code: 'DE-BY', name: 'Bayern' },
  { code: 'DE-BE', name: 'Berlin' },
  { code: 'DE-BB', name: 'Brandenburg' },
  { code: 'DE-HB', name: 'Bremen' },
  { code: 'DE-HH', name: 'Hamburg' },
  { code: 'DE-HE', name: 'Hessen' },
  { code: 'DE-MV', name: 'Mecklenburg-Vorpommern' },
  { code: 'DE-NI', name: 'Niedersachsen' },
  { code: 'DE-NW', name: 'Nordrhein-Westfalen' },
  { code: 'DE-RP', name: 'Rheinland-Pfalz' },
  { code: 'DE-SL', name: 'Saarland' },
  { code: 'DE-SN', name: 'Sachsen' },
  { code: 'DE-ST', name: 'Sachsen-Anhalt' },
  { code: 'DE-SH', name: 'Schleswig-Holstein' },
  { code: 'DE-TH', name: 'Thüringen' },
];

/**
 * Statewide holidays on top of the nine nationwide ones, from the Länder
 * Feiertagsgesetze, e.g.:
 * - Bayern: Art. 1 FTG, https://www.gesetze-bayern.de/Content/Document/BayFTG-1
 * - Baden-Württemberg: § 1 FTG, https://www.landesrecht-bw.de/bsbw/document/jlr-FeiertGBWpP1
 * - Sachsen: § 1 SächsSFG, https://www.revosax.sachsen.de/vorschrift/3970-Saechsisches-Sonn-und-Feiertagsgesetz
 * - Berlin: § 1 FTG (Frauentag since 2019), Mecklenburg-Vorpommern: § 2 FTG MV
 *   (Frauentag since 2023), Thüringen: § 2 ThürFtG (Weltkindertag since 2019),
 *   Bremen, Hamburg, Niedersachsen, Schleswig-Holstein: Reformationstag since 2018.
 * Days that only some municipalities keep are left out: Mariä Himmelfahrt
 * in Bayern (Catholic-majority municipalities only, Art. 1 Abs. 1 Nr. 2 FTG),
 * Fronleichnam in parts of Sachsen and Thüringen, and the Augsburger
 * Friedensfest (8 August, city of Augsburg). Sunday holidays (Ostersonntag,
 * Pfingstsonntag in Brandenburg) never move a deadline and are not listed.
 */
type LandDay = 'epiphany' | 'womensDay' | 'corpusChristi' | 'assumption' | 'childrensDay' | 'reformation' | 'allSaints' | 'repentance';

const LAND_DAYS: Record<string, readonly LandDay[]> = {
  'DE-BW': ['epiphany', 'corpusChristi', 'allSaints'],
  'DE-BY': ['epiphany', 'corpusChristi', 'allSaints'],
  'DE-BE': ['womensDay'],
  'DE-BB': ['reformation'],
  'DE-HB': ['reformation'],
  'DE-HH': ['reformation'],
  'DE-HE': ['corpusChristi'],
  'DE-MV': ['womensDay', 'reformation'],
  'DE-NI': ['reformation'],
  'DE-NW': ['corpusChristi', 'allSaints'],
  'DE-RP': ['corpusChristi', 'allSaints'],
  'DE-SL': ['corpusChristi', 'assumption', 'allSaints'],
  'DE-SN': ['reformation', 'repentance'],
  'DE-ST': ['epiphany', 'reformation'],
  'DE-SH': ['reformation'],
  'DE-TH': ['childrensDay', 'reformation'],
};

function dayOf(day: LandDay, year: number): string {
  switch (day) {
    case 'epiphany': return ymd(year, 1, 6);
    case 'womensDay': return ymd(year, 3, 8);
    case 'corpusChristi': return easterOffset(year, 60);
    case 'assumption': return ymd(year, 8, 15);
    case 'childrensDay': return ymd(year, 9, 20);
    case 'reformation': return ymd(year, 10, 31);
    case 'allSaints': return ymd(year, 11, 1);
    case 'repentance': {
      // Buß- und Bettag: the Wednesday before 23 November (§ 1 SächsSFG).
      const nov22 = new Date(year, 10, 22);
      return ymd(year, 11, 22 - ((nov22.getDay() - 3 + 7) % 7));
    }
  }
}

/** Statewide holidays of `land` (ISO 3166-2, e.g. 'DE-BY') in `year`, beyond the nationwide ones; empty for an unknown code. */
export function landHolidays(year: number, land: string): string[] {
  return (LAND_DAYS[land.trim().toUpperCase()] ?? []).map((d) => dayOf(d, year));
}
