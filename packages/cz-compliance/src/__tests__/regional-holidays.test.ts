import { describe, expect, it } from 'vitest';
import { CH } from '../countries/ch/index.js';
import { DE } from '../countries/de/index.js';
import { LI } from '../countries/li/index.js';
import { countryHolidayOn, isCountryWorkingDay, isPackHolidayRegion, nextCountryWorkingDay, packHolidayRegions, packHolidays } from '../country-profile.js';
import { upcomingPackDeadlines } from '../pack-tax-deadlines.js';

const has = (days: readonly string[], ...dates: string[]) => dates.every((d) => days.includes(d));

describe('German Länder holidays', () => {
  it('adds Fronleichnam, Heilige Drei Könige and Allerheiligen in Bayern, 2026–2028', () => {
    expect(has(DE.holidays(2026, 'DE-BY'), '2026-01-06', '2026-06-04', '2026-11-01')).toBe(true);
    expect(has(DE.holidays(2027, 'DE-BY'), '2027-01-06', '2027-05-27', '2027-11-01')).toBe(true);
    expect(has(DE.holidays(2028, 'DE-BY'), '2028-01-06', '2028-06-15', '2028-11-01')).toBe(true);
    // Mariä Himmelfahrt is municipal in Bayern, statewide in the Saarland.
    expect(DE.holidays(2026, 'DE-BY')).not.toContain('2026-08-15');
    expect(DE.holidays(2026, 'DE-SL')).toContain('2026-08-15');
  });

  it('puts Buß- und Bettag on the Wednesday before 23 November in Sachsen only', () => {
    expect(DE.holidays(2026, 'DE-SN')).toContain('2026-11-18');
    expect(DE.holidays(2027, 'DE-SN')).toContain('2027-11-17');
    expect(DE.holidays(2028, 'DE-SN')).toContain('2028-11-22');
    expect(DE.holidays(2026, 'DE-ST')).not.toContain('2026-11-18');
  });

  it('knows the newer ones: Frauentag BE/MV, Weltkindertag TH, Reformationstag in the north', () => {
    expect(DE.holidays(2027, 'DE-BE')).toContain('2027-03-08');
    expect(DE.holidays(2027, 'DE-MV')).toEqual(expect.arrayContaining(['2027-03-08', '2027-10-31']));
    expect(DE.holidays(2026, 'DE-TH')).toEqual(expect.arrayContaining(['2026-09-20', '2026-10-31']));
    expect(DE.holidays(2026, 'DE-HH')).toContain('2026-10-31');
    expect(DE.holidays(2026, 'DE-NW')).not.toContain('2026-10-31');
  });

  it('stays nationwide without a Land', () => {
    expect(DE.holidays(2026)).toEqual(DE.holidays(2026, null));
    expect(DE.holidays(2026)).toHaveLength(9);
  });
});

describe('Swiss cantonal holidays', () => {
  it('keeps the Easter days per canton, 2026–2028', () => {
    expect(has(CH.holidays(2026, 'CH-ZH'), '2026-01-02', '2026-04-03', '2026-04-06', '2026-05-01', '2026-05-25', '2026-12-26')).toBe(true);
    expect(has(CH.holidays(2027, 'CH-ZH'), '2027-03-26', '2027-03-29', '2027-05-17')).toBe(true);
    expect(has(CH.holidays(2028, 'CH-ZH'), '2028-04-14', '2028-04-17', '2028-06-05')).toBe(true);
    // Ticino and Valais do not keep Karfreitag; Ticino has Corpus Domini and San Pietro e Paolo.
    expect(CH.holidays(2026, 'CH-TI')).not.toContain('2026-04-03');
    expect(CH.holidays(2026, 'CH-VS')).not.toContain('2026-04-03');
    expect(has(CH.holidays(2028, 'CH-TI'), '2028-06-15', '2028-06-29')).toBe(true);
  });

  it('computes the moving local days', () => {
    // Jeûne genevois: Thursday after the first Sunday of September.
    expect(['2026-09-10', '2027-09-09', '2028-09-07'].map((d) => CH.holidays(+d.slice(0, 4), 'CH-GE').includes(d))).toEqual([true, true, true]);
    // Lundi du Jeûne fédéral (VD): Monday after the third Sunday of September.
    expect(['2026-09-21', '2027-09-20', '2028-09-18'].map((d) => CH.holidays(+d.slice(0, 4), 'CH-VD').includes(d))).toEqual([true, true, true]);
    // Näfelser Fahrt: first Thursday of April, a week later in Holy Week (2 Apr 2026 is in it).
    expect(['2026-04-09', '2027-04-01', '2028-04-06'].map((d) => CH.holidays(+d.slice(0, 4), 'CH-GL').includes(d))).toEqual([true, true, true]);
    expect(CH.holidays(2026, 'CH-GL')).not.toContain('2026-04-02');
  });

  it('drops Stephanstag in Uri when Christmas is a Friday or Monday', () => {
    expect(CH.holidays(2026, 'CH-UR')).not.toContain('2026-12-26'); // Friday
    expect(CH.holidays(2028, 'CH-UR')).not.toContain('2028-12-26'); // Monday
    expect(CH.holidays(2027, 'CH-UR')).toContain('2027-12-26');
    expect(CH.holidays(2028, 'CH-SZ')).toContain('2028-12-26');
  });

  it('gives Neuchâtel 1 March and the extra days only after a Sunday', () => {
    expect(CH.holidays(2027, 'CH-NE')).toContain('2027-03-01');
    expect(CH.holidays(2028, 'CH-NE')).not.toContain('2028-01-02'); // 1 Jan 2028 is a Saturday
    expect(CH.holidays(2023, 'CH-NE')).toContain('2023-01-02'); // 1 Jan 2023 was a Sunday
  });

  it('stays at the four common days without a canton', () => {
    expect(CH.holidays(2026)).toEqual(['2026-01-01', '2026-05-14', '2026-08-01', '2026-12-25']);
  });

  it('moves the MWST deadline off a cantonal holiday (Art. 20 Abs. 3 VwVG)', () => {
    // Q4 2026 + 60 days = Monday 1 March 2027, a holiday in Neuchâtel.
    const q = (canton?: string) => CH.deadlines!(2027, canton).find((d) => d.kind === 'vat_return_quarterly')!.date;
    expect(q()).toBe('2027-03-01');
    expect(q('CH-NE')).toBe('2027-03-02');
  });
});

describe('region-aware working days', () => {
  it('lists regions only for packs that declare them', () => {
    expect(packHolidayRegions('DE')).toHaveLength(16);
    expect(packHolidayRegions('CH')).toHaveLength(26);
    expect(packHolidayRegions('LI')).toEqual([]);
    expect(packHolidayRegions('CZ')).toEqual([]);
    expect(LI.holidayRegions).toBeUndefined();
    expect(isPackHolidayRegion('DE', 'de-by')).toBe(true);
    expect(isPackHolidayRegion('DE', 'CH-ZH')).toBe(false);
  });

  it('uses the region for holidays and due dates', () => {
    const corpusChristi = new Date(2026, 5, 4);
    expect(isCountryWorkingDay(corpusChristi, 'DE')).toBe(true);
    expect(isCountryWorkingDay(corpusChristi, 'DE', 'DE-BY')).toBe(false);
    expect(countryHolidayOn(corpusChristi, 'DE', 'DE-BY')?.key).toBe('publicHoliday');
    expect(nextCountryWorkingDay(corpusChristi, 'DE', 'DE-BY')).toEqual(new Date(2026, 5, 5));
    expect(nextCountryWorkingDay(corpusChristi, 'DE')).toEqual(corpusChristi);
    expect(packHolidays('CH', 2026, 'CH-GE')).toContain('2026-12-31');
  });

  it('ignores a region of another country', () => {
    expect(isCountryWorkingDay(new Date(2026, 5, 4), 'DE', 'CH-LU')).toBe(true);
    expect(packHolidays('DE', 2026, 'CH-LU')).toEqual(DE.holidays(2026));
  });

  it('passes the region to the tax calendar', () => {
    const profile = { country: 'CH', vatStatus: 'payer' as const, legalEntity: true };
    const dates = (region?: string) =>
      upcomingPackDeadlines({ ...profile, region }, '2027-02-20', 15).filter((d) => d.key === 'ch.vat_return_quarterly').map((d) => d.date);
    expect(dates()).toEqual(['2027-03-01']);
    expect(dates('CH-NE')).toEqual(['2027-03-02']);
  });
});
