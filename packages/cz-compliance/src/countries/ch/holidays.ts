import type { Subdivision } from '../types.js';
import { addDays, easterOffset, isoDate, ymd } from '../de/dates.js';

/**
 * Cantonal holidays for working-day maths (due dates, Art. 20 Abs. 3 VwVG:
 * the holidays of the canton of the party's domicile count).
 *
 * Source: Bundesamt für Justiz, "Gesetzliche Feiertage und Tage, die in der
 * Schweiz wie gesetzliche Feiertage behandelt werden" (list under Art. 11 of
 * the European Convention on the Calculation of Time-Limits, SR 0.221.122.3),
 * Stand 1 January 2011:
 * https://www.bj.admin.ch/dam/de/sd-web/MW4dthCLc4Nv/kant-feiertage.pdf
 * Both "gesetzlich anerkannt" and "wie gesetzliche Feiertage behandelt" days
 * are included, since both stop a time limit. Days that only apply in some
 * municipalities are left out (SO Josefstag and patronal days, AI
 * Mauritiustag, NE Fête-Dieu in Le Landeron); FR keeps its Catholic days
 * although a few Lac/See communes do not observe them.
 * Näfelser Fahrt (GL): first Thursday of April, a week later when that falls
 * in Holy Week (Glarus Nord market calendar: 9 Apr 2026, 1 Apr 2027, 6 Apr 2028).
 */
export const SWISS_CANTONS: readonly Subdivision[] = [
  { code: 'CH-AG', name: 'Aargau' },
  { code: 'CH-AI', name: 'Appenzell Innerrhoden' },
  { code: 'CH-AR', name: 'Appenzell Ausserrhoden' },
  { code: 'CH-BE', name: 'Bern' },
  { code: 'CH-BL', name: 'Basel-Landschaft' },
  { code: 'CH-BS', name: 'Basel-Stadt' },
  { code: 'CH-FR', name: 'Fribourg / Freiburg' },
  { code: 'CH-GE', name: 'Genève' },
  { code: 'CH-GL', name: 'Glarus' },
  { code: 'CH-GR', name: 'Graubünden' },
  { code: 'CH-JU', name: 'Jura' },
  { code: 'CH-LU', name: 'Luzern' },
  { code: 'CH-NE', name: 'Neuchâtel' },
  { code: 'CH-NW', name: 'Nidwalden' },
  { code: 'CH-OW', name: 'Obwalden' },
  { code: 'CH-SG', name: 'St. Gallen' },
  { code: 'CH-SH', name: 'Schaffhausen' },
  { code: 'CH-SO', name: 'Solothurn' },
  { code: 'CH-SZ', name: 'Schwyz' },
  { code: 'CH-TG', name: 'Thurgau' },
  { code: 'CH-TI', name: 'Ticino' },
  { code: 'CH-UR', name: 'Uri' },
  { code: 'CH-VD', name: 'Vaud' },
  { code: 'CH-VS', name: 'Valais / Wallis' },
  { code: 'CH-ZG', name: 'Zug' },
  { code: 'CH-ZH', name: 'Zürich' },
];

type Day =
  | 'berchtold' // 2 Jan
  | 'epiphany' // 6 Jan
  | 'mar1' // 1 Mar, Instauration de la République (NE)
  | 'joseph' // 19 Mar
  | 'goodFriday'
  | 'easterMonday'
  | 'may1'
  | 'whitMonday'
  | 'corpusChristi'
  | 'jun23' // Plébiscite jurassien (JU)
  | 'jun29' // Peter und Paul (TI)
  | 'assumption' // 15 Aug
  | 'bruderklaus' // 25 Sep (OW)
  | 'allSaints'
  | 'immaculate' // 8 Dec
  | 'stephen' // 26 Dec
  | 'stephenUnlessMonFri' // 26 Dec, not when Christmas is a Monday or Friday
  | 'dec31'
  | 'naefelserFahrt'
  | 'jeuneVaudois' // Monday after the third Sunday of September
  | 'jeuneGenevois' // Thursday after the first Sunday of September
  | 'neJan2' // 2 Jan only when 1 Jan is a Sunday
  | 'neDec26'; // 26 Dec only when 25 Dec is a Sunday

const EASTER_SET: readonly Day[] = ['goodFriday', 'easterMonday', 'whitMonday'];
const CATHOLIC: readonly Day[] = ['corpusChristi', 'assumption', 'allSaints', 'immaculate'];

const CANTON_DAYS: Record<string, readonly Day[]> = {
  'CH-ZH': ['berchtold', ...EASTER_SET, 'may1', 'stephen'],
  'CH-BE': ['berchtold', ...EASTER_SET, 'stephen'],
  'CH-LU': ['berchtold', ...EASTER_SET, ...CATHOLIC, 'stephen'],
  'CH-UR': ['epiphany', 'joseph', ...EASTER_SET, ...CATHOLIC, 'stephenUnlessMonFri'],
  'CH-SZ': ['epiphany', 'joseph', ...EASTER_SET, ...CATHOLIC, 'stephen'],
  'CH-OW': ['berchtold', ...EASTER_SET, ...CATHOLIC, 'bruderklaus', 'stephen'],
  'CH-NW': ['berchtold', 'joseph', ...EASTER_SET, ...CATHOLIC, 'stephen'],
  'CH-GL': ['berchtold', ...EASTER_SET, 'naefelserFahrt', 'allSaints', 'stephen'],
  'CH-ZG': ['berchtold', ...EASTER_SET, ...CATHOLIC, 'stephen'],
  'CH-FR': ['berchtold', ...EASTER_SET, ...CATHOLIC, 'stephen'],
  'CH-SO': ['berchtold', ...EASTER_SET, 'may1', 'corpusChristi', 'assumption', 'allSaints', 'stephen'],
  'CH-BS': [...EASTER_SET, 'may1', 'stephen'],
  'CH-BL': [...EASTER_SET, 'may1', 'stephen'],
  'CH-SH': ['berchtold', ...EASTER_SET, 'may1', 'stephen'],
  'CH-AR': [...EASTER_SET, 'stephenUnlessMonFri'],
  'CH-AI': [...EASTER_SET, ...CATHOLIC, 'stephenUnlessMonFri'],
  'CH-SG': ['berchtold', ...EASTER_SET, 'allSaints', 'stephen'],
  'CH-GR': [...EASTER_SET, 'stephen'],
  'CH-AG': ['berchtold', ...EASTER_SET, 'may1', ...CATHOLIC, 'stephen'],
  'CH-TG': ['berchtold', ...EASTER_SET, 'may1', 'stephen'],
  'CH-TI': ['epiphany', 'joseph', 'easterMonday', 'may1', 'whitMonday', 'corpusChristi', 'jun29', 'assumption', 'allSaints', 'immaculate', 'stephen'],
  'CH-VD': ['berchtold', ...EASTER_SET, 'jeuneVaudois'],
  'CH-VS': ['berchtold', 'joseph', 'easterMonday', 'whitMonday', ...CATHOLIC, 'stephen'],
  'CH-NE': ['neJan2', 'mar1', 'goodFriday', 'may1', 'neDec26'],
  'CH-GE': [...EASTER_SET, 'jeuneGenevois', 'dec31'],
  'CH-JU': ['berchtold', ...EASTER_SET, 'may1', 'corpusChristi', 'jun23', 'assumption', 'allSaints'],
};

const weekday = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d).getDay();
};

/** The `n`-th `dow` (0 = Sunday) of a month. */
function nthWeekday(year: number, month: number, dow: number, n: number): string {
  const first = new Date(year, month - 1, 1);
  const offset = (dow - first.getDay() + 7) % 7;
  return isoDate(new Date(year, month - 1, 1 + offset + (n - 1) * 7));
}

function naefelserFahrt(year: number): string {
  const thursday = nthWeekday(year, 4, 4, 1);
  const palmSunday = easterOffset(year, -7);
  const holySaturday = easterOffset(year, -1);
  return thursday >= palmSunday && thursday <= holySaturday ? addDays(thursday, 7) : thursday;
}

function dayOf(day: Day, year: number): string | null {
  switch (day) {
    case 'berchtold': return ymd(year, 1, 2);
    case 'epiphany': return ymd(year, 1, 6);
    case 'mar1': return ymd(year, 3, 1);
    case 'joseph': return ymd(year, 3, 19);
    case 'goodFriday': return easterOffset(year, -2);
    case 'easterMonday': return easterOffset(year, 1);
    case 'may1': return ymd(year, 5, 1);
    case 'whitMonday': return easterOffset(year, 50);
    case 'corpusChristi': return easterOffset(year, 60);
    case 'jun23': return ymd(year, 6, 23);
    case 'jun29': return ymd(year, 6, 29);
    case 'assumption': return ymd(year, 8, 15);
    case 'bruderklaus': return ymd(year, 9, 25);
    case 'allSaints': return ymd(year, 11, 1);
    case 'immaculate': return ymd(year, 12, 8);
    case 'stephen': return ymd(year, 12, 26);
    case 'stephenUnlessMonFri': {
      const christmas = weekday(ymd(year, 12, 25));
      return christmas === 1 || christmas === 5 ? null : ymd(year, 12, 26);
    }
    case 'dec31': return ymd(year, 12, 31);
    case 'naefelserFahrt': return naefelserFahrt(year);
    case 'jeuneVaudois': return addDays(nthWeekday(year, 9, 0, 3), 1);
    case 'jeuneGenevois': return addDays(nthWeekday(year, 9, 0, 1), 4);
    case 'neJan2': return weekday(ymd(year, 1, 1)) === 0 ? ymd(year, 1, 2) : null;
    case 'neDec26': return weekday(ymd(year, 12, 25)) === 0 ? ymd(year, 12, 26) : null;
  }
}

/** Cantonal holidays of `canton` (ISO 3166-2, e.g. 'CH-ZH') in `year`; empty for an unknown code. */
export function cantonalHolidays(year: number, canton: string): string[] {
  const days = CANTON_DAYS[canton.trim().toUpperCase()] ?? [];
  return days.map((d) => dayOf(d, year)).filter((d): d is string => d !== null);
}
