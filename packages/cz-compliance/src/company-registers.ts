/**
 * National company registers of the country packs, behind one entry point
 * (`searchCountryRegister`). Each answer is untrusted: fields are mapped one
 * by one and capped (`capRegistryHit`). A register that needs a key the
 * owner has not configured, or that cannot answer the query (a name where it
 * only knows numbers), falls back to the GLEIF LEI index of that country.
 *
 * Key-less:
 * - EE — e-Business Register autocomplete (ariregister.rik.ee; name or registrikood; CC BY 4.0)
 * - LV — Uzņēmumu reģistrs open data on data.gov.lv (CKAN datastore; name or reg. nr; CC0)
 * - LT — Registrų centras JAR open data on get.data.gov.lt (name or company code; no address)
 * - SG — ACRA "Entities with UEN" on data.gov.sg (name or UEN; Singapore Open Data Licence)
 * - HK — Companies Registry open data (data.cr.gov.hk; name prefix or BRN / CR number)
 * - RO — ANAF PlatitorTvaRest v9 (CUI only; also says whether the company is VAT registered)
 * - BE, BG, CY, GR, HR, HU, LU, MT, PT, SE, SI, IE, NL, EE — the local number
 *   where it is also the VAT number goes to VIES, which returns name and address
 *
 * Free key / subscription (env var in the backend):
 * - AU — ABN Lookup JSON (ABN, ACN or name; GUID)
 * - NZ — NZBN API v5 (name or NZBN; subscription key)
 * - JP — Corporate Number Web-API v4 (corporate number or name; application ID)
 * - CA — Corporations Canada (federal corporation number only; user key)
 * - IE — CRO web services (name or company number; e-mail + API key)
 * - NL — KvK Zoeken API v2 (name or KvK number; paid subscription)
 *
 * Everything else (AE, BH, ES, IS, KR, LI, OM, QA, SA, TH …) is GLEIF by name.
 */
import { countryPack } from './countries/index.js';
import type { CountryTaxIdKind } from './countries/types.js';
import { lookupVies, searchGleif, type RegistryHit } from './foreign-registries.js';

/**
 * Countries the typeahead offers a register of their own for, beyond the
 * older FR / NO / PL / GB / FI / DK / CH / DE / AT / IT / US entries.
 */
export const COUNTRY_REGISTERS = [
  'AE', 'AU', 'BE', 'BG', 'BH', 'CA', 'CY', 'EE', 'ES', 'GR', 'HK', 'HR', 'HU', 'IE', 'IS', 'JP', 'KR',
  'LI', 'LT', 'LU', 'LV', 'MT', 'NL', 'NZ', 'OM', 'PT', 'QA', 'RO', 'SA', 'SE', 'SG', 'SI', 'TH',
] as const;
export type CountryRegister = (typeof COUNTRY_REGISTERS)[number];

/** Keys for the registers that need one. A missing key means GLEIF instead. */
export interface CountryRegisterKeys {
  /** ABN Lookup web services GUID (abr.business.gov.au/Tools/WebServices). */
  abnGuid?: string;
  /** NZBN API subscription key (portal.api.business.govt.nz). */
  nzbnKey?: string;
  /** Corporate Number Web-API application ID (houjin-bangou.nta.go.jp/webapi). */
  houjinAppId?: string;
  /** ISED API catalogue user key (api.ised-isde.canada.ca). */
  canadaKey?: string;
  /** CRO web services account e-mail and key (services.cro.ie). */
  croEmail?: string;
  croKey?: string;
  /** KvK API key (developers.kvk.nl). */
  kvkKey?: string;
}

const TIMEOUT_MS = 8000;
const LIMIT = 6;

// ---------------------------------------------------------------- shared

/** Registry text as one plain line: no control characters, no runs of spaces, at most `max` characters. */
function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const s = String(value)
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return s && s.toUpperCase() !== 'NULL' ? s.slice(0, max) : null;
}

/** Caps every field of a register answer, so a broken or hostile register cannot flood a form. */
export function capRegistryHit(hit: RegistryHit): RegistryHit {
  return {
    registry: hit.registry,
    regNumber: text(hit.regNumber, 40),
    vatId: text(hit.vatId, 30),
    name: text(hit.name, 200) ?? '',
    street: text(hit.street, 200),
    city: text(hit.city, 100),
    postalCode: text(hit.postalCode, 20),
    country: /^[A-Z]{2}$/.test(hit.country) ? hit.country : 'XX',
    isVatPayer: typeof hit.isVatPayer === 'boolean' ? hit.isVatPayer : null,
  };
}

const titleCase = (s: string | null | undefined): string | null =>
  s ? s.toLowerCase().replace(/(^|[\s\-'/(])(\p{L})/gu, (_m, sep: string, ch: string) => sep + ch.toUpperCase()) : null;
/** Title-cases only text a register shouts ("CLP HOLDINGS LIMITED"). */
const calm = (s: string | null | undefined): string | null => (s && s === s.toUpperCase() ? titleCase(s) : (s ?? null));

async function request(url: string, init: { headers?: Record<string, string>; method?: string; body?: string } = {}): Promise<Response | null> {
  const res = await fetch(url, { method: init.method ?? 'GET', headers: { accept: 'application/json', ...init.headers }, body: init.body, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`${new URL(url).host} responded ${res.status}`);
  return res;
}

async function getJson<T>(url: string, init?: { headers?: Record<string, string>; method?: string; body?: string }): Promise<T | null> {
  const res = await request(url, init);
  if (!res) return null;
  // Some registers answer an odd query with an HTML maintenance page and a 200: no result, not an error.
  try {
    return JSON.parse(await res.text()) as T;
  } catch {
    return null;
  }
}

/** Whether `value` passes the pack's own format/checksum rule for that kind of ID (true when the pack has none). */
function packAccepts(country: string, kind: CountryTaxIdKind, value: string): boolean {
  const spec = countryPack(country)?.taxIds.find((s) => s.kind === kind);
  return spec ? spec.validate(spec.normalize(value)) : true;
}

const compact = (q: string) => q.replace(/[\s.\-/]/g, '').toUpperCase();
/** A query that is a number with at most a few letters around it, not a name. */
const looksLikeId = (q: string) => /\d{4}/.test(q.replace(/[\s.\-/]/g, '')) && !/[a-z]{3}/i.test(q.replace(/^(CHE|FL)/i, ''));

// ---------------------------------------------------------------- VIES by local number

/**
 * Where a pack's local number is also its VAT number (or is the bare VAT
 * number without the prefix), VIES gives the name and address for it.
 * Returns the VAT ID to ask VIES, or null.
 */
export function localNumberAsVatId(country: string, q: string): string | null {
  const v = compact(q).replace(new RegExp(`^${country === 'GR' ? 'EL' : country}`), '');
  switch (country) {
    case 'BE':
      return /^[01]?\d{9}$/.test(v) && packAccepts('BE', 'company', v) ? `BE${v.padStart(10, '0')}` : null;
    case 'BG':
      return /^\d{9}(\d{4})?$/.test(v) ? `BG${v}` : null;
    case 'HR':
      return /^\d{11}$/.test(v) ? `HR${v}` : null;
    case 'PT':
      return /^\d{9}$/.test(v) ? `PT${v}` : null;
    case 'SI':
      return /^\d{8}$/.test(v) ? `SI${v}` : null;
    case 'GR':
      return /^\d{9}$/.test(v) ? `EL${v}` : null;
    case 'HU': {
      // The adószám "12345678-1-23": its first 8 digits are the VAT number.
      const m = /^(\d{8})(\d{3})?$/.exec(v);
      return m ? `HU${m[1]}` : null;
    }
    case 'SE': {
      // Organisationsnummer → SE + the 10 digits + 01.
      if (!/^(\d{2})?\d{10}(01)?$/.test(v)) return null;
      const org = v.length === 14 ? v.slice(0, 10) : v.length === 12 && /^(16|19|20)/.test(v) ? v.slice(2) : v.slice(0, 10);
      return packAccepts('SE', 'company', org) ? `SE${org}01` : null;
    }
    case 'CY':
      return /^\d{8}[A-Z]$/.test(v) ? `CY${v}` : null;
    case 'LU':
    case 'MT':
      return /^\d{8}$/.test(v) ? `${country}${v}` : null;
    case 'IE':
      return /^\d{7}[A-W][A-IW]?$/.test(v) || /^\d[A-Z+*]\d{5}[A-W]$/.test(v) ? `IE${v}` : null;
    case 'NL':
      return /^\d{9}B\d{2}$/.test(v) ? `NL${v}` : null;
    case 'EE':
      // KMKR: 9 digits; the 8-digit registrikood goes to the e-Business Register instead.
      return /^\d{9}$/.test(v) ? `EE${v}` : null;
    case 'LT':
      // 12 digits = PVM kodas; the 9-digit one is usually the company code (JAR).
      return /^\d{12}$/.test(v) ? `LT${v}` : null;
    default:
      return null;
  }
}

// ---------------------------------------------------------------- EE

interface EeCompany {
  reg_code?: number | string;
  name?: string;
  status?: string;
  legal_address?: string;
  zip_code?: string;
}

/** "Harju maakond, Tallinn, Kristiine linnaosa, Mustamäe tee 3" → street + city. */
export function splitEeAddress(address: string | null | undefined): { street: string | null; city: string | null } {
  const parts = (address ?? '').split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return { street: null, city: null };
  const street = parts.length > 1 ? parts[parts.length - 1]! : parts[0]!;
  const places = parts.slice(0, -1).filter((p) => !/ (maakond|linnaosa)$/i.test(p));
  const city = places.length ? places[places.length - 1]!.replace(/ linn$/i, '') : null;
  return { street, city };
}

/** Estonian e-Business Register autocomplete: a name or an 8-digit registrikood, at most 10 companies. */
export async function searchEstonia(q: string, limit = LIMIT): Promise<RegistryHit[]> {
  const data = await getJson<{ data?: EeCompany[] }>(`https://ariregister.rik.ee/est/api/autocomplete?${new URLSearchParams({ q: q.trim() })}`);
  return (data?.data ?? [])
    // R = entered in the register; anything else (liquidation, bankruptcy) is not a customer to pick.
    .filter((c) => c.reg_code && c.name && (c.status ?? 'R') === 'R')
    .slice(0, limit)
    .map((c) => {
      const { street, city } = splitEeAddress(c.legal_address);
      return { registry: 'EE' as const, regNumber: String(c.reg_code), vatId: null, name: c.name!, street, city, postalCode: c.zip_code ?? null, country: 'EE', isVatPayer: null };
    });
}

// ---------------------------------------------------------------- LV

const LV_RESOURCE = '25e80bf3-f107-4ab4-89ef-251b5b9374e9';

interface LvCompany {
  regcode?: number | string;
  name?: string;
  address?: string | null;
  index?: number | string | null;
  terminated?: string | null;
  closed?: string | null;
}

/** "Rīga, Pulkveža Brieža iela 12" → city + street. */
const splitLvAddress = (address: string | null | undefined) => {
  const parts = (address ?? '').split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return { street: parts[0] ?? null, city: null };
  return { street: parts.slice(1).join(', '), city: parts[0]! };
};

const mapLv = (c: LvCompany): RegistryHit => {
  const { street, city } = splitLvAddress(c.address);
  const index = c.index != null && String(c.index).trim() ? `LV-${String(c.index).trim().padStart(4, '0')}` : null;
  return { registry: 'LV', regNumber: String(c.regcode), vatId: null, name: c.name!, street, city, postalCode: index, country: 'LV', isVatPayer: null };
};

/** Latvian company register (Lursoft-free open data, updated daily): an 11-digit reg. nr or a name. */
export async function searchLatvia(q: string, limit = LIMIT): Promise<RegistryHit[]> {
  const number = compact(q).replace(/^LV/, '');
  const params = new URLSearchParams({ resource_id: LV_RESOURCE, limit: String(/^\d{11}$/.test(number) ? 1 : limit * 4) });
  if (/^\d{11}$/.test(number)) params.set('filters', JSON.stringify({ regcode: Number(number) }));
  else {
    // Our own tsquery ("word & prefix:*"), so a half-typed last word still matches; only letters and digits
    // reach it, since a stray "(" or "|" in raw tsquery syntax is a 409.
    const words = (q.trim().match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 6);
    if (words.length === 0) return [];
    params.set('q', JSON.stringify({ name: words.map((w, i) => (i === words.length - 1 ? `${w}:*` : w)).join(' & ') }));
    params.set('plain', 'false');
  }
  const data = await getJson<{ result?: { records?: LvCompany[] } }>(`https://data.gov.lv/dati/api/3/action/datastore_search?${params}`);
  const needle = q.trim().toLowerCase();
  const rank = (c: LvCompany) => {
    const n = (c.name ?? '').toLowerCase();
    return n.includes(needle) ? 0 : 1;
  };
  return (data?.result?.records ?? [])
    .filter((c) => c.regcode && c.name && !c.terminated && !(c.closed ?? '').trim())
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, limit)
    .map(mapLv);
}

// ---------------------------------------------------------------- LT

const LT_MODEL = 'https://get.data.gov.lt/datasets/gov/rc/jar/iregistruoti/JuridinisAsmuo';

interface LtCompany {
  ja_kodas?: number | string;
  ja_pavadinimas?: string;
  isreg_data?: string | null;
}

/**
 * Lithuanian register of legal entities (JAR). A 9-digit company code looks
 * one up, anything else is a case-insensitive "name contains" (`lower()`:
 * plain `contains` compares case-sensitively). No address is published.
 */
export async function searchLithuania(q: string, limit = LIMIT): Promise<RegistryHit[]> {
  const code = compact(q).replace(/^LT/, '');
  const select = 'select(ja_kodas,ja_pavadinimas,isreg_data)';
  // Spinta has no escape for a double quote inside "…"; a name is found without it.
  const term = q.trim().replace(/["\\]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 100);
  if (!/^\d{9}$/.test(code) && !term) return [];
  const url = /^\d{9}$/.test(code)
    ? `${LT_MODEL}?ja_kodas=${code}&${select}`
    : `${LT_MODEL}?isreg_data=null&ja_pavadinimas.lower().contains(${encodeURIComponent(`"${term}"`)})&${select}&limit(${limit * 2})`;
  const data = await getJson<{ _data?: LtCompany[] }>(url);
  const seen = new Set<string>();
  const hits: RegistryHit[] = [];
  for (const c of data?._data ?? []) {
    if (!c.ja_kodas || !c.ja_pavadinimas || c.isreg_data || seen.has(String(c.ja_kodas))) continue;
    seen.add(String(c.ja_kodas));
    hits.push({ registry: 'LT', regNumber: String(c.ja_kodas), vatId: null, name: c.ja_pavadinimas, street: null, city: null, postalCode: null, country: 'LT', isVatPayer: null });
  }
  return hits.slice(0, limit);
}

// ---------------------------------------------------------------- SG

const SG_DATASET = 'd_3f960c10fed6145404ca7b821f263b87';

interface SgEntity {
  uen?: string;
  entity_name?: string;
  uen_status_desc?: string;
  reg_street_name?: string | null;
  reg_postal_code?: string | null;
}

/**
 * ACRA entities on data.gov.sg (monthly): a UEN or a name (whole words, no
 * prefixes). Key-less use allows ~4 requests per 10 s. `filters` is ignored
 * next to `q`, so deregistered entities are dropped here.
 */
export async function searchSingapore(q: string, limit = LIMIT): Promise<RegistryHit[]> {
  const uen = compact(q);
  const byUen = /^(\d{8}[A-Z]|\d{9}[A-Z]|[TSR]\d{2}[A-Z]{2}\d{4}[A-Z])$/.test(uen);
  const ask = async (filter: object, key: 'filters' | 'q', rows: number) => {
    const params = new URLSearchParams({ resource_id: SG_DATASET, limit: String(rows), [key]: JSON.stringify(filter) });
    const data = await getJson<{ result?: { records?: SgEntity[] } }>(`https://data.gov.sg/api/action/datastore_search?${params}`);
    return data?.result?.records ?? [];
  };
  let records: SgEntity[];
  if (byUen) records = await ask({ uen }, 'filters', limit * 2);
  else {
    records = await ask({ entity_name: q.trim() }, 'q', limit * 2);
    // A half-typed last word ("singapore airl") matches nothing: ask for the whole words, keep names going on with the rest.
    const words = q.trim().split(/\s+/);
    if (records.length === 0 && words.length > 1) {
      const head = words.slice(0, -1).join(' ');
      const tail = words[words.length - 1]!.toLowerCase();
      records = (await ask({ entity_name: head }, 'q', 100)).filter((e) => (e.entity_name ?? '').toLowerCase().split(/\s+/).some((w) => w.startsWith(tail)));
    }
  }
  return records
    .filter((e) => e.uen && e.entity_name && e.uen_status_desc !== 'Deregistered')
    .slice(0, limit)
    .map((e) => ({
      registry: 'SG' as const,
      regNumber: e.uen!,
      vatId: null,
      name: calm(e.entity_name) ?? e.entity_name!,
      street: calm(e.reg_street_name),
      city: 'Singapore',
      postalCode: e.reg_postal_code ?? null,
      country: 'SG',
      isVatPayer: null,
    }));
}

// ---------------------------------------------------------------- HK

interface HkCompany {
  Brn?: string;
  English_Company_Name?: string | null;
  Chinese_Company_Name?: string | null;
  Address_of_Registered_Office?: string | null;
}

/**
 * Hong Kong Companies Registry (live local companies, daily): the 8-digit
 * BRN (or an old CR number) exactly, or the start of an English or Chinese name.
 */
export async function searchHongKong(q: string, limit = LIMIT): Promise<RegistryHit[]> {
  const id = compact(q);
  const brn = /^\d{8}/.exec(id)?.[0] ?? (/^C?\d{6,7}$/.test(id) ? id : null);
  const query = brn && looksLikeId(q) ? { key1: 'Brn', key2: 'equal', key3: brn } : { key1: 'Comp_name', key2: 'begins_with', key3: q.trim().slice(0, 100) };
  const params = new URLSearchParams({ 'query[0][key1]': query.key1, 'query[0][key2]': query.key2, 'query[0][key3]': query.key3, format: 'json' });
  const data = await getJson<HkCompany[]>(`https://data.cr.gov.hk/cr/api/api/v1/api_builder/json/local/search?${params}`);
  return (Array.isArray(data) ? data : [])
    .filter((c) => c.Brn && (text(c.English_Company_Name, 200) || text(c.Chinese_Company_Name, 200)))
    .slice(0, limit)
    .map((c) => ({
      registry: 'HK' as const,
      regNumber: c.Brn!,
      vatId: null,
      name: calm(text(c.English_Company_Name, 200)) ?? text(c.Chinese_Company_Name, 200)!,
      street: calm(text(c.Address_of_Registered_Office, 200)?.replace(/,?\s*HONG KONG$/i, '')),
      city: 'Hong Kong',
      postalCode: null,
      country: 'HK',
      isVatPayer: null,
    }));
}

// ---------------------------------------------------------------- RO

interface RoFound {
  date_generale?: { cui?: number | string; denumire?: string; adresa?: string; codPostal?: string | null };
  inregistrare_scop_Tva?: { scpTVA?: boolean };
  stare_inactiv?: { dataRadiere?: string | null };
  adresa_sediu_social?: { sdenumire_Strada?: string; snumar_Strada?: string; sdenumire_Localitate?: string; scod_Postal?: string };
}

/** Romanian taxpayer register (ANAF, 1 request/s): by CUI only, with the VAT registration. */
export async function lookupRomania(cui: string): Promise<RegistryHit[]> {
  const digits = compact(cui).replace(/^RO/, '');
  if (!/^\d{2,10}$/.test(digits)) return [];
  const data = await getJson<{ found?: RoFound[] }>('https://webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify([{ cui: Number(digits), data: new Date().toISOString().slice(0, 10) }]),
  });
  return (data?.found ?? [])
    .filter((f) => f.date_generale?.denumire && !text(f.stare_inactiv?.dataRadiere, 20))
    .map((f) => {
      const g = f.date_generale!;
      const a = f.adresa_sediu_social ?? {};
      const vat = f.inregistrare_scop_Tva?.scpTVA === true;
      const street = [titleCase(text(a.sdenumire_Strada, 150)), text(a.snumar_Strada, 20)].filter(Boolean).join(' ');
      return {
        registry: 'RO' as const,
        regNumber: String(g.cui ?? digits),
        vatId: vat ? `RO${g.cui ?? digits}` : null,
        name: g.denumire!,
        street: street || calm(text(g.adresa, 200)),
        city: titleCase(text(a.sdenumire_Localitate, 100)),
        postalCode: text(a.scod_Postal, 10) ?? text(g.codPostal, 10),
        country: 'RO',
        isVatPayer: typeof f.inregistrare_scop_Tva?.scpTVA === 'boolean' ? vat : null,
      };
    });
}

// ---------------------------------------------------------------- AU

interface AbnDetails {
  Abn?: string;
  AbnStatus?: string;
  Acn?: string;
  AddressPostcode?: string;
  AddressState?: string;
  EntityName?: string;
  Gst?: string | null;
  Message?: string;
}

/** ABN Lookup answers JSONP even without a callback: `callback({...})`. */
async function getJsonp<T>(url: string): Promise<T | null> {
  const res = await request(url);
  if (!res) return null;
  const body = (await res.text()).trim();
  const m = /^[\w$.]+\(([\s\S]*)\)\s*;?$/.exec(body);
  return JSON.parse(m ? m[1]! : body) as T;
}

/** Australian Business Register: an ABN (11 digits), an ACN (9 digits) or a name. Null without a GUID. */
export async function searchAustralia(q: string, guid: string | undefined, limit = LIMIT): Promise<RegistryHit[] | null> {
  if (!guid) return null;
  const n = compact(q).replace(/^AU/, '');
  const base = 'https://abr.business.gov.au/json';
  if (/^\d{9}$|^\d{11}$/.test(n)) {
    const kind = n.length === 11 ? 'Abn' : 'Acn';
    const d = await getJsonp<AbnDetails>(`${base}/${kind}Details.aspx?${new URLSearchParams({ [kind.toLowerCase()]: n, guid })}`);
    if (!d?.Abn || !d.EntityName || /cancel/i.test(d.AbnStatus ?? '')) return [];
    const gst = Boolean(text(d.Gst, 20));
    return [{ registry: 'AU', regNumber: d.Abn, vatId: gst ? d.Abn : null, name: calm(d.EntityName) ?? d.EntityName, street: null, city: null, postalCode: d.AddressPostcode || null, country: 'AU', isVatPayer: gst }];
  }
  const d = await getJsonp<{ Names?: { Abn?: string; Name?: string }[] }>(`${base}/MatchingNames.aspx?${new URLSearchParams({ name: q.trim(), maxResults: String(limit), guid })}`);
  const seen = new Set<string>();
  return (d?.Names ?? [])
    .filter((x) => x.Abn && x.Name && !seen.has(x.Abn) && seen.add(x.Abn))
    .slice(0, limit)
    .map((x) => ({ registry: 'AU' as const, regNumber: x.Abn!, vatId: null, name: calm(x.Name) ?? x.Name!, street: null, city: null, postalCode: null, country: 'AU', isVatPayer: null }));
}

// ---------------------------------------------------------------- NZ

interface NzEntity {
  nzbn?: string;
  entityName?: string;
  entityStatusDescription?: string;
  addresses?: { addressList?: { addressType?: string; address1?: string; address2?: string; address3?: string; address4?: string; postCode?: string; endDate?: string | null }[] };
  gstNumbers?: { gstNumber?: string }[];
}

/** NZBN register (companies, sole traders, partnerships …): a 13-digit NZBN or a name. Null without a key. */
export async function searchNewZealand(q: string, key: string | undefined, limit = LIMIT): Promise<RegistryHit[] | null> {
  if (!key) return null;
  const base = 'https://api.business.govt.nz/gateway/nzbn/v5';
  const headers = { 'Ocp-Apim-Subscription-Key': key };
  const nzbn = compact(q);
  if (/^94\d{11}$/.test(nzbn)) {
    const e = await getJson<NzEntity>(`${base}/entities/${nzbn}`, { headers });
    if (!e?.nzbn || !e.entityName || /removed|closed/i.test(e.entityStatusDescription ?? '')) return [];
    const list = (e.addresses?.addressList ?? []).filter((a) => !a.endDate);
    const a = list.find((x) => x.addressType === 'REGISTERED') ?? list.find((x) => x.addressType === 'OFFICE') ?? list[0];
    const lines = a ? [a.address2, a.address3, a.address4].map((l) => text(l, 100)).filter(Boolean) : [];
    const gst = text(e.gstNumbers?.[0]?.gstNumber, 20);
    return [{ registry: 'NZ', regNumber: e.nzbn, vatId: gst, name: e.entityName, street: text(a?.address1, 200), city: lines[lines.length - 1] ?? null, postalCode: text(a?.postCode, 10), country: 'NZ', isVatPayer: gst ? true : null }];
  }
  const params = new URLSearchParams({ 'search-term': q.trim(), 'entity-status': 'Registered', 'page-size': String(limit) });
  const data = await getJson<{ items?: NzEntity[] }>(`${base}/entities?${params}`, { headers });
  return (data?.items ?? [])
    .filter((e) => e.nzbn && e.entityName)
    .slice(0, limit)
    .map((e) => ({ registry: 'NZ' as const, regNumber: e.nzbn!, vatId: null, name: e.entityName!, street: null, city: null, postalCode: null, country: 'NZ', isVatPayer: null }));
}

// ---------------------------------------------------------------- JP

const XML_ENTITIES: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const xmlTag = (xml: string, name: string): string | null => {
  const m = new RegExp(`<${name}>([^<]*)</${name}>`).exec(xml);
  const v = m?.[1]?.replace(/&(lt|gt|amp|quot|apos|#\d+);/g, (_m, e: string) => XML_ENTITIES[e] ?? String.fromCharCode(Number(e.slice(1)))).trim();
  return v || null;
};

/** Parses the Web-API's XML (type=12) answer. */
export function parseHoujinXml(xml: string, limit = LIMIT): RegistryHit[] {
  const hits: RegistryHit[] = [];
  for (const block of xml.split('<corporation>').slice(1)) {
    const number = xmlTag(block, 'corporateNumber');
    const name = xmlTag(block, 'name') ?? xmlTag(block, 'enName');
    if (!number || !name || xmlTag(block, 'closeDate') || xmlTag(block, 'latest') === '0') continue;
    const city = [xmlTag(block, 'prefectureName'), xmlTag(block, 'cityName')].filter(Boolean).join('');
    const pc = xmlTag(block, 'postCode');
    hits.push({
      registry: 'JP',
      regNumber: number,
      vatId: null,
      name,
      street: xmlTag(block, 'streetNumber'),
      city: city || null,
      postalCode: pc && /^\d{7}$/.test(pc) ? `${pc.slice(0, 3)}-${pc.slice(3)}` : pc,
      country: 'JP',
      isVatPayer: null,
    });
    if (hits.length >= limit) break;
  }
  return hits;
}

/**
 * National Tax Agency corporate numbers: a 13-digit 法人番号 (or a T-number
 * of an invoice issuer) or the start of a name, Japanese or, for a Latin
 * query, the registered English name. Closed corporations are left out. Null without an ID.
 */
export async function searchJapan(q: string, appId: string | undefined, limit = LIMIT): Promise<RegistryHit[] | null> {
  if (!appId) return null;
  const n = compact(q).replace(/^T/, '');
  const params = /^\d{13}$/.test(n)
    ? `num?${new URLSearchParams({ id: appId, number: n, type: '12', history: '0' })}`
    : `name?${new URLSearchParams({ id: appId, name: q.trim().slice(0, 150), type: '12', mode: '1', target: /^[\x20-\x7e]+$/.test(q.trim()) ? '3' : '1', close: '0' })}`;
  const res = await request(`https://api.houjin-bangou.nta.go.jp/4/${params}`, { headers: { accept: 'application/xml' } });
  return res ? parseHoujinXml(await res.text(), limit) : [];
}

// ---------------------------------------------------------------- CA

interface CaCorporation {
  corporationNumber?: number | string;
  businessNumber?: number | string | null;
  corporateName?: { legalName?: string };
  status?: string;
  registeredOffice?: { line1?: string; line2?: string; city?: string; subdivision?: string; postalCode?: string; country?: string };
}

/**
 * Corporations Canada (federal corporations only): by corporation number,
 * the API has no name search. Null without a key or for anything but a
 * corporation number, so the caller can ask GLEIF instead.
 */
export async function lookupCanada(q: string, key: string | undefined): Promise<RegistryHit[] | null> {
  const n = compact(q);
  if (!key || !/^\d{6,7}$/.test(n)) return null;
  const c = await getJson<CaCorporation>(`https://apigateway-passerelledapi.ised-isde.canada.ca/cc/api/v1/corporations/${n}`, { headers: { user_key: key } });
  const name = c?.corporateName?.legalName;
  if (!c || !name || c.status === 'dissolved') return [];
  const o = c.registeredOffice ?? {};
  return [
    {
      registry: 'CA',
      regNumber: String(c.corporationNumber ?? n),
      vatId: null,
      name,
      street: [o.line1, o.line2].map((l) => text(l, 100)).filter(Boolean).join(', ') || null,
      city: [text(o.city, 80), text(o.subdivision, 10)].filter(Boolean).join(' ') || null,
      postalCode: text(o.postalCode, 10),
      country: /^[A-Z]{2}$/.test(o.country ?? '') ? o.country! : 'CA',
      isVatPayer: null,
    },
  ];
}

// ---------------------------------------------------------------- IE

interface CroCompany {
  company_num?: number | string;
  company_name?: string;
  company_addr_1?: string;
  company_addr_2?: string;
  company_addr_3?: string;
  company_addr_4?: string;
  company_status_desc?: string;
  eircode?: string;
}

/** Irish Companies Registration Office: a company number or the start of a name. Null without credentials. */
export async function searchIreland(q: string, email: string | undefined, key: string | undefined, limit = LIMIT): Promise<RegistryHit[] | null> {
  if (!email || !key) return null;
  const num = compact(q);
  const params = new URLSearchParams({ company_bus_ind: 'C', max: String(limit), format: 'json' });
  if (/^\d{1,6}$/.test(num)) params.set('company_num', num);
  else {
    params.set('company_name', q.trim().slice(0, 100));
    params.set('searchType', '2');
  }
  const auth = `Basic ${Buffer.from(`${email}:${key}`).toString('base64')}`;
  const data = await getJson<CroCompany[]>(`https://services.cro.ie/cws/companies?${params}`, { headers: { authorization: auth } });
  return (Array.isArray(data) ? data : [])
    .filter((c) => c.company_num && c.company_name && !/dissolved/i.test(c.company_status_desc ?? ''))
    .slice(0, limit)
    .map((c) => {
      const lines = [c.company_addr_1, c.company_addr_2, c.company_addr_3, c.company_addr_4].map((l) => text(l, 100)).filter(Boolean) as string[];
      return {
        registry: 'IE' as const,
        regNumber: String(c.company_num),
        vatId: null,
        name: calm(c.company_name) ?? c.company_name!,
        street: calm(lines.length > 1 ? lines.slice(0, -1).join(', ') : (lines[0] ?? null)),
        city: lines.length > 1 ? calm(lines[lines.length - 1]!.replace(/^Co\.?\s+/i, '')) : null,
        postalCode: text(c.eircode, 10),
        country: 'IE',
        isVatPayer: null,
      };
    });
}

// ---------------------------------------------------------------- NL

interface KvkResult {
  kvkNummer?: string;
  naam?: string;
  type?: string;
  adres?: { binnenlandsAdres?: { straatnaam?: string; huisnummer?: number | string; huisletter?: string; postcode?: string; plaats?: string } };
}

/** Dutch Chamber of Commerce (KvK) search: an 8-digit KvK number or a name. Null without a key. */
export async function searchNetherlands(q: string, key: string | undefined, limit = LIMIT): Promise<RegistryHit[] | null> {
  if (!key) return null;
  const n = compact(q);
  const params = new URLSearchParams({ resultatenPerPagina: String(limit * 2) });
  if (/^\d{8}$/.test(n)) params.set('kvkNummer', n);
  else params.set('naam', q.trim().slice(0, 100));
  const data = await getJson<{ resultaten?: KvkResult[] }>(`https://api.kvk.nl/api/v2/zoeken?${params}`, { headers: { apikey: key } });
  const seen = new Set<string>();
  const hits: RegistryHit[] = [];
  // One row per establishment: the head office (or the legal entity) speaks for the company.
  const ordered = [...(data?.resultaten ?? [])].sort((a, b) => Number(b.type === 'hoofdvestiging') - Number(a.type === 'hoofdvestiging'));
  for (const r of ordered) {
    if (!r.kvkNummer || !r.naam || seen.has(r.kvkNummer)) continue;
    seen.add(r.kvkNummer);
    const a = r.adres?.binnenlandsAdres;
    const street = a?.straatnaam ? [a.straatnaam, `${a.huisnummer ?? ''}${a.huisletter ?? ''}`].filter(Boolean).join(' ') : null;
    hits.push({ registry: 'NL', regNumber: r.kvkNummer, vatId: null, name: r.naam, street, city: a?.plaats ?? null, postalCode: a?.postcode ?? null, country: 'NL', isVatPayer: null });
  }
  return hits.slice(0, limit);
}

// ---------------------------------------------------------------- dispatcher

/** The GLEIF name search of one country, for names only (an ID matches no legal name). */
const gleifByName = (q: string, country: string) => (q.trim().length >= 3 && !looksLikeId(q) ? searchGleif(q, country) : Promise.resolve([]));

/**
 * The register of one pack country. A number goes to the register that
 * knows it (after the pack's own format check, so a typo costs no request),
 * a name to the national register when it searches names, GLEIF otherwise.
 * Throws on an outage, like the other clients, so the caller does not cache it.
 */
export async function searchCountryRegister(country: CountryRegister, rawQuery: string, keys: CountryRegisterKeys = {}): Promise<RegistryHit[]> {
  const q = rawQuery.trim().slice(0, 120);
  if (q.length < 2) return [];
  const isId = looksLikeId(q);
  const vatId = isId ? localNumberAsVatId(country, q) : null;

  let hits: RegistryHit[] | null = null;
  switch (country) {
    case 'EE':
      if (vatId) hits = packAccepts('EE', 'vat', vatId) ? await lookupVies(vatId) : [];
      else if (isId) hits = packAccepts('EE', 'company', q) ? await searchEstonia(compact(q).replace(/^EE/, '')) : [];
      else hits = q.length >= 3 ? await searchEstonia(q) : [];
      break;
    case 'LV':
      if (isId) hits = packAccepts('LV', 'company', compact(q).replace(/^LV/, '')) ? await searchLatvia(q) : [];
      else hits = q.length >= 3 ? await searchLatvia(q) : [];
      break;
    case 'LT':
      if (vatId) hits = await lookupVies(vatId);
      else if (isId) hits = packAccepts('LT', 'company', q) ? await searchLithuania(q) : [];
      else hits = q.length >= 3 ? await searchLithuania(q) : [];
      break;
    case 'SG':
      if (isId) hits = packAccepts('SG', 'company', q) ? await searchSingapore(q) : [];
      else hits = q.length >= 3 ? await searchSingapore(q) : [];
      break;
    case 'HK':
      hits = isId || q.length >= 3 ? await searchHongKong(q) : [];
      break;
    case 'RO':
      if (isId) hits = packAccepts('RO', 'company', compact(q).replace(/^RO/, '')) ? await lookupRomania(q) : [];
      break;
    case 'AU':
      if (isId && !packAccepts('AU', 'company', q) && compact(q).length === 11) hits = [];
      else hits = await searchAustralia(q, keys.abnGuid);
      break;
    case 'NZ':
      hits = isId && /^94\d{11}$/.test(compact(q)) && !packAccepts('NZ', 'company', q) ? [] : await searchNewZealand(q, keys.nzbnKey);
      break;
    case 'JP':
      hits = isId && /^T?\d{13}$/.test(compact(q)) && !packAccepts('JP', 'company', compact(q).replace(/^T/, '')) ? [] : await searchJapan(q, keys.houjinAppId);
      break;
    case 'CA':
      hits = isId ? await lookupCanada(q, keys.canadaKey) : null;
      break;
    case 'IE':
      if (vatId) hits = packAccepts('IE', 'vat', vatId) ? await lookupVies(vatId) : [];
      else hits = await searchIreland(q, keys.croEmail, keys.croKey);
      break;
    case 'NL':
      if (vatId) hits = await lookupVies(vatId);
      else if (isId && /^\d{8}$/.test(compact(q)) && !packAccepts('NL', 'company', q)) hits = [];
      else hits = await searchNetherlands(q, keys.kvkKey);
      break;
    default:
      if (vatId) hits = await lookupVies(vatId);
  }
  return (hits ?? (await gleifByName(q, country))).map(capRegistryHit);
}
