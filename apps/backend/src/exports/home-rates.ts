/**
 * Converting a foreign-currency document into the company's home currency
 * with the rate the home country's VAT law prescribes:
 *  - CZK: the ČNB list valid on the day (§ 38 odst. 1 ZDPH);
 *  - EUR: the ECB reference rate published the day before
 *    (§ 26 ods. 1 zákona č. 222/2004 Z. z.), which art. 91(2) of Directive
 *    2006/112/EC allows every euro-area country to use;
 *  - any other home currency: the official list of that currency
 *    (`homeRateSource` in cz-compliance): the pack's statutory one where
 *    the law names it (PL NBP and RO BNR, from the day before the tax
 *    point), else the home central bank or tax authority (HMRC monthly for
 *    GBP, Riksbank for SEK, MNB for HUF…) on the tax point;
 *  - when that list is unavailable (no source for NZD, SGD, HKD; a feed
 *    with only the latest list asked for an older day; a network error; a
 *    currency the list does not quote): the ECB cross rate through the euro.
 *
 * `source` in the result says which list was really used, so the document
 * never names a bank whose rate it does not carry.
 *
 * Every rate here is units of the home currency per 1 unit of `currency`,
 * which is what `invoices.exchange_rate` and `expenses.exchange_rate` store.
 */
import {
  fetchRateList,
  homeRateSource,
  rateListDay,
  rateRowFor,
  type HomeCurrency,
  type HomeRateSource,
  type RateList,
  type RateSourceId,
  type RateSourceSpec,
} from "@faktur/cz-compliance";
import { getCnbDay } from "./cnb-rates";
import { getEcbFixing } from "./ecb-rates";

/** Where a rate came from: ČNB, the ECB (a euro home), an ECB cross rate, or one of the official lists. */
export type RateOrigin = "cnb" | "ecb" | "ecb_cross" | Exclude<RateSourceId, "ecb">;

export interface HomeRate {
  rate: number;
  /** Day of the published list the rate comes from (YYYY-MM-DD); the first day of the month or quarter for HMRC and the US Treasury. */
  date: string;
  source: RateOrigin;
}

/** Home per 1 unit of the currency from two "per 1 EUR" fixings (EUR itself is 1). */
export function ecbCrossRate(homePerEur: number, currencyPerEur: number): number {
  return homePerEur / currencyPerEur;
}

const pad = (n: number) => String(n).padStart(2, "0");
/** Local calendar day as YYYY-MM-DD, the same day the ČNB and ECB lookups use. */
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const LATEST_TTL_MS = 60 * 60 * 1000;
const MAX_CACHED_LISTS = 400;
const listCache = new Map<string, { pending: Promise<RateList | null>; expires: number }>();

/** Test hook: forget every cached official list. */
export function clearOfficialRateCache() {
  listCache.clear();
}

/**
 * One fetch per (source, day): a whole list answers every currency of
 * that day, and some feeds allow only a few calls a minute (Riksbank).
 * A past day never changes; today's list or the latest one is kept an hour.
 */
function officialList(spec: RateSourceSpec, day: string | null): Promise<RateList | null> {
  const key = `${spec.id}:${day ?? "latest"}`;
  const hit = listCache.get(key);
  if (hit && hit.expires > Date.now()) return hit.pending;
  const pending = fetchRateList(spec, day);
  const expires = day == null || day >= isoDay(new Date()) ? Date.now() + LATEST_TTL_MS : Number.POSITIVE_INFINITY;
  listCache.delete(key);
  listCache.set(key, { pending, expires });
  while (listCache.size > MAX_CACHED_LISTS) listCache.delete(listCache.keys().next().value!);
  // A failed fetch is not cached; the next call retries.
  void pending.then((list) => {
    if (!list && listCache.get(key)?.pending === pending) listCache.delete(key);
  });
  return pending;
}

/** The rate of `code` from the home currency's official list, or null when that list cannot give it. */
async function officialRate(home: HomeRateSource, code: string, taxPoint: Date): Promise<HomeRate | null> {
  const today = isoDay(new Date());
  const wanted = rateListDay(isoDay(taxPoint), home.list);
  const day = wanted > today ? today : wanted;
  if (home.spec.earliest && day < home.spec.earliest) return null;
  // A feed with only the latest list serves a day on or after that list, never an older one.
  const list = await officialList(home.spec, home.spec.earliest ? day : null);
  if (!list || list.date > day) return null;
  const row = rateRowFor(home.spec, list, code);
  return row ? { rate: row.perUnit, date: list.date, source: home.spec.id as Exclude<RateSourceId, "ecb"> } : null;
}

async function ecbCross(home: string, code: string, day: Date): Promise<HomeRate | null> {
  const homeFixing = await getEcbFixing(home, day);
  if (!homeFixing) return null;
  if (code === "EUR") return { rate: homeFixing.rate, date: homeFixing.day, source: "ecb_cross" };
  const fixing = await getEcbFixing(code, day);
  if (!fixing) return null;
  return { rate: ecbCrossRate(homeFixing.rate, fixing.rate), date: fixing.day < homeFixing.day ? fixing.day : homeFixing.day, source: "ecb_cross" };
}

export async function getHomeRateDay(home: HomeCurrency, currency: string, day: Date): Promise<HomeRate | null> {
  const code = currency.toUpperCase();
  if (code === home) return null;
  if (home === "EUR") {
    const fixing = await getEcbFixing(code, day);
    return fixing ? { rate: 1 / fixing.rate, date: fixing.day, source: "ecb" } : null;
  }
  if (home !== "CZK") {
    const official = homeRateSource(home);
    return (official ? await officialRate(official, code, day) : null) ?? (await ecbCross(home, code, day));
  }
  const list = await getCnbDay(day);
  const rate = list?.rates.get(code)?.rate;
  return rate == null ? null : { rate, date: list!.date, source: "cnb" };
}

/** Home currency per 1 unit of `currency`; 1 for the home currency itself, null when unavailable. */
export async function getHomeRate(home: HomeCurrency, currency: string, day?: Date | null): Promise<number | null> {
  if (currency.toUpperCase() === home) return 1;
  return (await getHomeRateDay(home, currency, day ?? new Date()))?.rate ?? null;
}
