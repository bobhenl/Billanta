import { countryPack } from '@faktur/cz-compliance';
import { formatDates, upcomingDates } from '../format';
import type { CityCountryModule, CityFact } from '../types';

/**
 * Germany: pages in German.
 *
 * City: the Gewerbesteuer-Hebesatz the city has set (§ 16 GewStG), as listed
 * by the DIHK "Realsteuer-Hebesätze 2025" tables (Gemeinden ab 20.000
 * Einwohnern, Stand 30.06.2025), checked 2026-12-08:
 * https://www.dihk.de/de/serviceportal/fuer-gewerbetreibende-unternehmer/hebesaetze-158400
 * Matched to the GeoNames city by name within its Land; the DIHK row name is
 * in the comment. Gewerbesteuer applies to Gewerbetreibende, not to
 * Freiberufler, and the page says so. Update the table yearly (the DIHK
 * publishes in summer); Mainz and Koblenz changed theirs for 2025.
 *
 * Land: the statewide holidays beyond the nationwide ones, from the country
 * pack (packages/cz-compliance/src/countries/de/holidays.ts, which cites the
 * Länder Feiertagsgesetze). They move payment and filing deadlines (§ 193
 * BGB, § 108 Abs. 3 AO).
 */
const HEBESATZ_SOURCE = {
  title: 'DIHK – Realsteuer-Hebesätze 2025 (Stand 30.06.2025)',
  url: 'https://www.dihk.de/de/serviceportal/fuer-gewerbetreibende-unternehmer/hebesaetze-158400'
};

/** Gewerbesteuer-Hebesatz in percent, Stand 30.06.2025, by city slug. */
const HEBESATZ: Readonly<Record<string, number>> = {
  berlin: 410, // Berlin, Stadt
  hamburg: 470, // Hamburg, Freie und Hansestadt
  muenchen: 490, // München, Landeshauptstadt
  koeln: 475, // Köln, Stadt
  'frankfurt-am-main': 460, // Frankfurt am Main, Stadt
  duesseldorf: 440, // Düsseldorf, Stadt
  stuttgart: 420, // Stuttgart, Landeshauptstadt
  essen: 480, // Essen, Stadt
  dortmund: 485, // Dortmund, Stadt
  dresden: 450, // Dresden, Stadt
  bremen: 460, // Bremen, Stadt
  nuernberg: 467, // Nürnberg
  hannover: 480, // Hannover, Landeshauptstadt
  leipzig: 460, // Leipzig, Stadt
  duisburg: 505, // Duisburg, Stadt
  bochum: 495, // Bochum, Stadt
  wuppertal: 490, // Wuppertal, Stadt
  bielefeld: 480, // Bielefeld, Stadt
  bonn: 537, // Bonn, Stadt
  muenster: 460, // Münster, Stadt
  mannheim: 430, // Mannheim, Universitätsstadt
  augsburg: 470, // Augsburg
  wiesbaden: 460, // Wiesbaden, Landeshauptstadt
  karlsruhe: 450, // Karlsruhe, Stadt
  gelsenkirchen: 480, // Gelsenkirchen, Stadt
  aachen: 475, // Aachen, Stadt
  moenchengladbach: 490, // Mönchengladbach, Stadt
  kiel: 450, // Kiel, Landeshauptstadt
  chemnitz: 450, // Chemnitz, Stadt
  braunschweig: 450, // Braunschweig, Stadt
  magdeburg: 450, // Magdeburg, Landeshauptstadt
  krefeld: 475, // Krefeld, Stadt
  'halle-saale': 450, // Halle (Saale), Stadt
  freiburg: 430, // Freiburg im Breisgau, Stadt
  mainz: 460, // Mainz, Stadt
  oberhausen: 580, // Oberhausen, Stadt
  erfurt: 470, // Erfurt, Stadt
  luebeck: 450, // Lübeck, Hansestadt
  hagen: 520, // Hagen, Stadt der FernUniversität
  rostock: 465, // Rostock, Hanse- und Universitätsstadt
  kassel: 440, // Kassel, documenta-Stadt
  potsdam: 470, // Potsdam, Stadt
  saarbruecken: 490, // Saarbrücken, Landeshauptstadt
  hamm: 465, // Hamm, Stadt
  muelheim: 580, // Mülheim an der Ruhr, Stadt
  herne: 500, // Herne, Stadt
  darmstadt: 459, // Darmstadt, Wissenschaftsstadt
  osnabrueck: 440, // Osnabrück, Stadt
  solingen: 475, // Solingen, Klingenstadt
  'ludwigshafen-am-rhein': 425, // Ludwigshafen am Rhein, Stadt
  leverkusen: 250, // Leverkusen, Stadt
  oldenburg: 439, // Oldenburg (Oldenburg), Stadt
  neuss: 455, // Neuss, Stadt
  regensburg: 425, // Regensburg
  heidelberg: 400, // Heidelberg, Stadt
  paderborn: 418, // Paderborn, Stadt
  wuerzburg: 420, // Würzburg
  fuerth: 440, // Fürth
  wolfsburg: 360, // Wolfsburg, Stadt
  recklinghausen: 520, // Recklinghausen, Stadt
  goettingen: 430, // Göttingen, Stadt
  heilbronn: 420, // Heilbronn, Universitätsstadt
  ingolstadt: 400, // Ingolstadt
  ulm: 360, // Ulm, Universitätsstadt
  bottrop: 490, // Bottrop, Stadt
  pforzheim: 435, // Pforzheim, Stadt
  offenbach: 440, // Offenbach am Main, Stadt
  bremerhaven: 460, // Bremerhaven, Stadt
  remscheid: 490, // Remscheid, Stadt
  reutlingen: 410, // Reutlingen, Stadt
  koblenz: 440, // Koblenz, Stadt
  siegen: 505, // Siegen, Universitätsstadt
  'bergisch-gladbach': 460, // Bergisch Gladbach, Stadt
  salzgitter: 440, // Salzgitter, Stadt
  jena: 450, // Jena, Stadt
  gera: 464, // Gera, Stadt
  moers: 495, // Moers, Stadt
  hildesheim: 440, // Hildesheim, Stadt
  erlangen: 440, // Erlangen
  trier: 430 // Trier, Stadt
};

export const de: CityCountryModule = {
  country: 'DE',
  regionLabel: () => 'Bundesland',
  regionName: (city) => countryPack('DE')?.subdivisions?.find((s) => s.code === city.region)?.name ?? null,
  facts(city, { locale, today }) {
    const facts: CityFact[] = [];
    const hebesatz = HEBESATZ[city.slug];
    if (hebesatz != null) {
      facts.push({
        id: 'hebesatz',
        scope: 'city',
        label: 'Gewerbesteuer-Hebesatz',
        value: `${hebesatz} %`,
        note: `Gewerbesteuer = Steuermessbetrag (3,5 % des Gewerbeertrags, bei Einzelunternehmen und Personengesellschaften erst über einem Freibetrag von 24.500 €, § 11 GewStG) × ${hebesatz} %. Gilt für Gewerbetreibende, nicht für Freiberufler. Stand 30.06.2025.`,
        source: HEBESATZ_SOURCE
      });
    }
    const pack = countryPack('DE');
    const land = city.region;
    if (pack && land) {
      const extra = upcomingDates(today, (y) => {
        const national = new Set(pack.holidays(y));
        return pack.holidays(y, land).filter((d) => !national.has(d));
      });
      if (extra.length > 0) {
        facts.push({
          id: 'land-holidays',
          scope: 'region',
          label: 'Zusätzliche Feiertage im Land (nächste 12 Monate)',
          value: formatDates(extra, locale),
          note: 'Fällt ein Zahlungs- oder Abgabetermin auf einen dieser Tage, verschiebt er sich auf den nächsten Werktag (§ 193 BGB, § 108 Abs. 3 AO).'
        });
      }
    }
    return facts;
  }
};
