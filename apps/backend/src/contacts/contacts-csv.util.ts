/**
 * Contacts CSV import/export — idea and the "match existing contacts,
 * report created/updated/skipped" flow adapted from faktorio's contact list
 * (https://github.com/capaj/faktorio, MIT © 2024-now Jiri Spac).
 *
 * Import is deliberately forgiving about where the file came from: it
 * accepts our own export, faktorio's export (`name`, `registration_no`,
 * `vat_no`, `main_email`, …), Fakturoid's subject export and plain Czech /
 * Slovak column names typed by hand in Excel. The delimiter (`;`, `,` or
 * tab) and a UTF-8 BOM are auto-detected.
 *
 * It also reads the customer lists other invoicing apps export, by the
 * column names their help pages document (MYOB, QuickBooks Online, Sage,
 * Lexware Office, sevdesk, FreeFinance, AbaNinja, Spiris, Bokio, Dinero,
 * freee). Their names go into the import wizard's app list
 * (apps/frontend/lib/import-apps.ts).
 */

import { isLegacyCountry } from "@faktur/cz-compliance";
import { csvText } from "../exports/csv-cell";
import { checkContactIds } from "./contact-ids";

export interface CsvContact {
  legalName: string;
  ico: string | null;
  dic: string | null;
  email: string | null;
  addressStreet: string | null;
  addressCity: string | null;
  addressPostalCode: string | null;
  addressCountry: string;
  internalNote: string | null;
}

export interface CsvSkip {
  line: number;
  reason: "missing_name" | "invalid_ico" | "invalid_email" | "invalid_country";
  name: string;
}

/**
 * Columns that only help build a contact: a person's first and last name
 * when the file has no company name, a display name used when the legal one
 * is missing, and a house number kept in its own column (AT, CH).
 */
type Field = keyof CsvContact | "street2" | "houseNumber" | "firstName" | "lastName" | "altName";

/** Normalised header (lowercase, no diacritics/spaces/punctuation) → field. */
const HEADER_ALIASES: Record<string, Field> = {};
const alias = (field: Field, ...names: string[]) => names.forEach((n) => (HEADER_ALIASES[normalizeHeader(n)] = field));
alias("legalName", "Název", "Nazev", "Firma", "Jméno", "Name", "Company", "Legal name", "legalName", "Obchodní jméno", "Odběratel", "Odberatel", "Názov", "Obchodné meno");
alias("ico", "IČO", "ICO", "IČ", "Registration no", "registration_no", "Company ID", "ico");
alias("dic", "DIČ", "DIC", "VAT no", "vat_no", "VAT ID", "VAT", "IČ DPH", "dic");
alias("email", "E-mail", "Email", "main_email", "Mail", "emails");
alias("addressStreet", "Ulice", "Street", "Adresa", "Address", "addressStreet", "Ulica");
alias("street2", "street2", "Ulice 2", "Address 2");
alias("addressCity", "Město", "Mesto", "Obec", "City", "addressCity");
alias("addressPostalCode", "PSČ", "PSC", "ZIP", "Postal code", "Postcode", "addressPostalCode");
alias("internalNote", "Interní poznámka", "Interni poznamka", "Soukromá poznámka", "Poznámka", "Poznamka", "Note", "Notes", "private_notes", "Internal note", "internalNote");
alias("addressCountry", "Země", "Zeme", "Stát", "Stat", "Krajina", "Country", "Country code", "addressCountry");

// Other apps' customer exports, by the column names their help pages give.
// MYOB (AU, NZ) cards: "Co./Last Name" is the company, or a person's surname next to "First Name".
alias("lastName", "Co./Last Name", "Last name", "Surname", "Nachname", "Efternamn");
alias("firstName", "First Name", "Vorname", "Förnamn");
alias("addressStreet", "Addr 1 - Line 1", "Main Address Line 1", "InvoiceAddress1", "Straße 1", "Straße", "Strasse", "Straße (Rechnungsadresse)", "Adresse", "Postadress", "市区町村・番地");
alias("street2", "Addr 1 - Line 2", "Main Address Line 2", "InvoiceAddress2");
alias("houseNumber", "Hausnummer");
alias("addressCity", "Main Address Town", "Town", "InvoiceCity", "Ort 1", "Ort", "By");
alias("addressPostalCode", "Main Address Post Code", "InvoicePostalCode", "PLZ 1", "PLZ", "Postnummer", "郵便番号");
alias("addressCountry", "Main Address Country", "InvoiceCountryCode", "Land 1", "Land", "Landekode");
alias("email", "Addr 1 - Email", "Email Address", "EmailAddress", "Main Contact Email", "E-Mail 1", "E-post");
// Sage, Lexware, sevdesk, FreeFinance, AbaNinja, Spiris, Bokio, Dinero, freee (official name).
alias("legalName", "Company Name", "Firmenname", "Organisation", "Unternehmensname", "Namn", "Kontaktnavn", "正式名称");
// QuickBooks Online lists the display name ("Customer") before the company; freee its common name.
alias("altName", "Customer", "Display name", "名前（通称）");
alias("ico", "A.B.N.", "ABN", "Corp.ID no.", "Organisationsnummer", "Organisationsnummr", "CVR-nummer", "CVR", "Unternehmens-Id");
alias("dic", "GST ID No.", "VAT Number", "VatNumber", "Umsatzsteuernummer", "Umsatzsteuer ID", "Umsatzsteuer-ID", "USt-IdNr.", "UIDNummer", "MWST-Nr.", "Momsnummer", "適格請求書発行事業者の登録番号");

/** Hand-typed Czech and Slovak spellings; every other name comes from `countryNames()`. */
const COUNTRY_NAMES: Record<string, string> = {
  "cesko": "CZ", "ceskarepublika": "CZ", "czechia": "CZ", "czechrepublic": "CZ", "cr": "CZ",
  "slovensko": "SK", "slovakia": "SK", "slovenskarepublika": "SK", "sr": "SK",
  "nemecko": "DE", "germany": "DE", "deutschland": "DE",
  "rakousko": "AT", "austria": "AT", "osterreich": "AT",
  "polsko": "PL", "poland": "PL", "polska": "PL",
  "madarsko": "HU", "hungary": "HU",
  "velkabritanie": "GB", "unitedkingdom": "GB", "uk": "GB",
  "usa": "US", "unitedstates": "US", "spojenestaty": "US",
};

export function normalizeHeader(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    // Letters of any script stay, so a Japanese (freee) header is not reduced to nothing.
    .replace(/[^\p{L}\p{N}]/gu, "");
}

/** Languages whose country names an exported "Land" / "Country" column may use. */
const COUNTRY_NAME_LANGUAGES = ["en", "de", "fr", "it", "es", "nl", "sv", "da", "nb", "fi", "pl", "cs", "sk", "hu", "ja"];
let countryNameIndex: Map<string, string> | null = null;

/** "Schweiz", "Sverige", "Australia" → code, built once from the runtime's own country names. */
function countryNames(): Map<string, string> {
  if (countryNameIndex) return countryNameIndex;
  const index = new Map<string, string>();
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  for (const language of COUNTRY_NAME_LANGUAGES) {
    let names: Intl.DisplayNames;
    try {
      names = new Intl.DisplayNames([language], { type: "region", fallback: "none" });
    } catch {
      continue;
    }
    for (const a of letters)
      for (const b of letters) {
        const code = a + b;
        let name: string | undefined;
        try {
          name = names.of(code);
        } catch {
          name = undefined;
        }
        const key = name ? normalizeHeader(name) : "";
        if (key && !index.has(key)) index.set(key, code);
      }
  }
  countryNameIndex = index;
  return index;
}

/** RFC 4180-ish parser: quoted fields, doubled quotes, newlines inside quotes. */
export function parseCsv(content: string): string[][] {
  const text = content.replace(/^﻿/, "");
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = [";", "\t", ","].reduce((best, d) => (count(firstLine, d) > count(firstLine, best) ? d : best), ",");

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        field += ch;
      }
    } else if (ch === '"' && field === "") {
      quoted = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

function count(line: string, ch: string): number {
  return line.split(ch).length - 1;
}

/**
 * Maps parsed CSV rows (first row = header) to contacts. Rows that can't
 * become a valid contact are reported with their 1-based file line instead
 * of failing the whole import. Throws `unknown_columns` when no header
 * matches the name column, i.e. the file is clearly not a contact list.
 * A row without a country is the company's own country (`defaultCountry`).
 */
export function mapContactRows(rows: string[][], defaultCountry = "CZ"): { contacts: { line: number; contact: CsvContact }[]; skipped: CsvSkip[] } {
  const [header, ...body] = rows;
  if (!header) return { contacts: [], skipped: [] };
  const columns = header.map((h) => HEADER_ALIASES[normalizeHeader(h)] ?? null);
  if (!columns.some((c) => c === "legalName" || c === "altName" || c === "lastName")) throw new Error("unknown_columns");

  const contacts: { line: number; contact: CsvContact }[] = [];
  const skipped: CsvSkip[] = [];
  body.forEach((cells, index) => {
    const line = index + 2;
    const raw: Partial<Record<Field, string>> = {};
    columns.forEach((field, i) => {
      const value = (cells[i] ?? "").trim();
      if (field && value && raw[field] === undefined) raw[field] = value;
    });

    const person = [raw.firstName, raw.lastName].filter(Boolean).join(" ");
    const name = raw.legalName ?? raw.altName ?? person;
    if (!name) return skipped.push({ line, reason: "missing_name", name: "" });

    const email = raw.email ? raw.email.split(/[,;\s]+/)[0] : null;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return skipped.push({ line, reason: "invalid_email", name });

    const country = normalizeCountry(raw.addressCountry, defaultCountry);
    if (!country) return skipped.push({ line, reason: "invalid_country", name });

    // The Czech and Slovak IČO is 8 digits (a shorter one lost its leading
    // zeros in Excel); any other country's IDs follow that country's pack.
    let ico = raw.ico ? raw.ico.replace(/\s/g, "") : null;
    let dic = raw.dic ? raw.dic.replace(/\s/g, "").toUpperCase() : null;
    if (isLegacyCountry(country)) {
      if (ico && /^\d{1,8}$/.test(ico)) ico = ico.padStart(8, "0");
      if (ico && !/^\d{8}$/.test(ico)) return skipped.push({ line, reason: "invalid_ico", name });
    } else {
      const ids = checkContactIds(country, { ico, dic });
      if (!ids.ok) return skipped.push({ line, reason: "invalid_ico", name });
      ico = ids.ico ?? null;
      dic = ids.dic ?? null;
    }

    const streetLine = [raw.addressStreet, raw.houseNumber].filter(Boolean).join(" ");
    const street = [streetLine, raw.street2].filter(Boolean).join(", ") || null;
    contacts.push({
      line,
      contact: {
        legalName: name,
        ico: ico ? ico.slice(0, 20) : null,
        dic: dic ? dic.slice(0, 20) : null,
        email,
        addressStreet: street,
        addressCity: raw.addressCity ?? null,
        addressPostalCode: raw.addressPostalCode ? raw.addressPostalCode.slice(0, 10) : null,
        addressCountry: country,
        internalNote: raw.internalNote ? raw.internalNote.slice(0, 4000) : null,
      },
    });
  });
  return { contacts, skipped };
}

/** A country code or name → ISO code; an empty value is `fallback` (the company's own country). */
export function normalizeCountry(value: string | undefined, fallback = "CZ"): string | null {
  if (!value) return fallback;
  if (/^[A-Za-z]{2}$/.test(value)) return value.toUpperCase();
  const key = normalizeHeader(value);
  return COUNTRY_NAMES[key] ?? countryNames().get(key) ?? null;
}

const EXPORT_HEADER = ["Název", "IČO", "DIČ", "E-mail", "Ulice", "Město", "PSČ", "Země", "Plátce DPH", "Interní poznámka"];

/** Czech-Excel-friendly export (`;`, BOM) whose header round-trips through `mapContactRows`. */
export function contactsToCsv(
  rows: { legalName: string; ico: string | null; dic: string | null; email: string | null; addressStreet: string | null; addressCity: string | null; addressPostalCode: string | null; addressCountry: string; isVatPayer: boolean | null; internalNote?: string | null }[],
): string {
  // Contacts can come from anonymous visitors (profile orders, buyer-details
  // links), so the names and notes are defused like every other export.
  const cell = (v: string | null | undefined) => (v ? csvText(v) : "");
  const lines = [
    EXPORT_HEADER,
    ...rows.map((r) => [
      r.legalName,
      r.ico,
      r.dic,
      r.email,
      r.addressStreet,
      r.addressCity,
      r.addressPostalCode,
      r.addressCountry,
      r.isVatPayer == null ? "" : r.isVatPayer ? "ano" : "ne",
      r.internalNote,
    ]),
  ];
  return "﻿" + lines.map((l) => l.map(cell).join(";")).join("\r\n") + "\r\n";
}

/**
 * Czech Excel's "CSV (oddělený středníkem)" is saved in windows-1250, not
 * UTF-8 — fall back to it when the bytes aren't valid UTF-8.
 */
export function decodeCsvBuffer(buffer: Buffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder("windows-1250").decode(buffer);
  }
}
