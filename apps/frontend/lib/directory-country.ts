/**
 * Country sections of the public directories (/accountants and /directory).
 * Each page lists the visitor's country by default and links every open
 * country as `?country=XX`, so crawlers reach them all. Czechia and Slovakia
 * stay one section, as they were before the directories opened up: Czech and
 * Slovak firms work across the border and the kraj filter covers both.
 */

/** The section key of a country: CZ for Czechia and Slovakia, else the code itself. */
export const sectionOf = (country: string): string => {
  const code = country.trim().toUpperCase();
  return code === 'SK' ? 'CZ' : code;
};

/**
 * Whether a company from `country` lists under a town: Czech and Slovak
 * municipalities have town pages, anywhere else the listing goes by country
 * and trade (the backend's directoryTownMissing asks the same).
 */
export const hasTownPages = (country: string | null | undefined): boolean => ['CZ', 'SK'].includes((country ?? '').trim().toUpperCase());

/** Listings grouped by section, in the order they came. */
export function groupBySection<T extends { country: string }>(items: readonly T[]): Record<string, T[]> {
  const out: Record<string, T[]> = {};
  for (const item of items) (out[sectionOf(item.country)] ??= []).push(item);
  return out;
}

/**
 * `?country=` as a section key, or undefined when it names no open country
 * (then the page lists the visitor's country, as without the parameter).
 */
export function countryParam(value: string | string[] | undefined, open: readonly string[]): string | undefined {
  const code = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return /^[A-Z]{2}$/.test(code) && open.includes(code) ? sectionOf(code) : undefined;
}

/**
 * The sections the country links offer: Czechia and Slovakia first, then
 * every other open country by name. Slovakia has no link of its own.
 */
export function sectionList(open: readonly string[], names: Readonly<Record<string, string>>, locale: string): string[] {
  const rest = [...new Set(open.map(sectionOf))].filter((c) => c !== 'CZ');
  rest.sort((a, b) => (names[a] ?? a).localeCompare(names[b] ?? b, locale));
  return ['CZ', ...rest];
}
