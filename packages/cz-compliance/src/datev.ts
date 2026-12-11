import type { AccountingDoc, AccountingExpense } from './accounting-xml.js';
import { isEuCountry } from './vat-status.js';

/*
 * DATEV-Format "Buchungsstapel" (EXTF, version 700, format category 21,
 * format version 13): issued invoices and expenses of one period as postings
 * a German tax adviser imports into DATEV Rechnungswesen.
 *
 * Sources (all public):
 * - Header: https://developer.datev.de/datev/platform/en/dtvf/formate/header
 * - Booking batch fields: https://developer.datev.de/de/file-format/details/datev-format/format-description/booking-batch
 * - Character set and CSV rules: https://developer.datev.de/datev/platform/en/dtvf
 *   (ISO-8859-1 / CP1252 by default, `;`, CR LF, text in double quotes, decimal comma)
 * - DATEV's sample file EXTF_Buchungsstapel.csv
 *   (https://developer.datev.de/assets/Musterdaten_DATEV_Format_0_7f9322b9cc.zip):
 *   the column headings below are copied from it, and it shows BU keys
 *   written unpadded in quotes ("3", "9", "501") with the person account in
 *   Konto and a revenue account without automatic function in Gegenkonto.
 * - Steuerschlüssel: DATEV doc 0907055, "Verfügbare Steuerschlüssel 2027
 *   SKR03/SKR04" (https://wissensplattform.apps.datev.de/help/document/0907055).
 * - Account functions: DATEV-Kontenrahmen SKR03 (Art.-Nr. 11174) and SKR04
 *   (Art.-Nr. 11175), 2026 edition, doc 0907817. A tax key may only be used
 *   with an account that has no automatic function (no "AM"/"AV"), so the
 *   postings go to the plain accounts 8200/4900 (SKR03) and 4200/6300
 *   (SKR04) and the key carries the VAT treatment.
 *
 * Not public or not decided by the spec, so left empty rather than guessed:
 * Leistungsdatum (field 115 needs field 116 "in consultation with the tax
 * adviser"), Fälligkeit and the foreign-currency fields (amounts are booked
 * in EUR at the document's stored rate).
 */

export type DatevChart = 'SKR03' | 'SKR04';

export interface DatevOptions {
  chart: DatevChart;
  /** Beraternummer, 1001–9999999. */
  consultantNumber: number;
  /** Mandantennummer, 1–99999. */
  clientNumber: number;
  /** Month the fiscal year starts in, 1–12. */
  fiscalYearStartMonth?: number;
  /** § 19 UStG Kleinunternehmer: every sale gets key 185 and no input VAT is claimed. */
  smallBusiness: boolean;
  /** "Erzeugt am"; defaults to now. */
  createdAt?: Date;
}

export interface DatevInput {
  period: { from: Date | string; to: Date | string };
  invoices: AccountingDoc[];
  expenses: (AccountingExpense & { supplierDic?: string | null; exchangeRate?: string | number | null })[];
}

/** Why the file cannot be built; the API turns the code into a 400. */
export class DatevError extends Error {
  constructor(
    readonly code: 'datev_bad_consultant' | 'datev_bad_client' | 'period_spans_fiscal_years' | 'missing_exchange_rate',
    readonly detail?: string,
  ) {
    super(detail ? `${code}: ${detail}` : code);
  }
}

/** Accounts per chart. Debtors 10000–69999 and creditors 70000–99999 are the same in both. */
const ACCOUNTS: Record<DatevChart, { revenue: number; expense: number }> = {
  SKR03: { revenue: 8200, expense: 4900 },
  SKR04: { revenue: 4200, expense: 6300 },
};
const DEBTOR = 10000;
const CREDITOR = 70000;
/** Sachkontenlänge: four-digit G/L accounts, so person accounts have five. */
const ACCOUNT_LENGTH = 4;

/** Steuerschlüssel from the 2027 table (the three-digit keys DATEV recommends; the old ones in comments). */
export const DATEV_KEYS = {
  output19: '101', // BU 3
  output7: '102', // BU 2
  domesticReverseCharge: '202', // BU 46, § 13b Abs. 5 UStG, UStVA Kz 60
  euService: '270', // BU 47, § 18b Satz 1 Nr. 2 UStG, Kz 21, ZM
  thirdCountry: '191', // nicht steuerbar Drittland, Kz 45
  smallBusiness: '185', // § 19 Abs. 1 UStG, Kz 48
  input19: '401', // BU 9
  input7: '402', // BU 8
  euServiceReceived19: '506', // BU 94, § 13b Abs. 1 UStG
  euServiceReceived7: '507', // BU 91
  foreignReceived19: '511', // § 13b Abs. 2 Nr. 1 UStG
  foreignReceived7: '512',
  reverseChargeReceived19: '501', // § 13b UStG, alle Steuertatbestände
  reverseChargeReceived7: '502',
} as const;

const COLUMNS = [
  'Umsatz (ohne Soll/Haben-Kz)', 'Soll/Haben-Kennzeichen', 'WKZ Umsatz', 'Kurs', 'Basis-Umsatz', 'WKZ Basis-Umsatz',
  'Konto', 'Gegenkonto (ohne BU-Schlüssel)', 'BU-Schlüssel', 'Belegdatum', 'Belegfeld 1', 'Belegfeld 2',
  'Skonto', 'Buchungstext', 'Postensperre', 'Diverse Adressnummer', 'Geschäftspartnerbank', 'Sachverhalt',
  'Zinssperre', 'Beleglink', 'Beleginfo - Art 1', 'Beleginfo - Inhalt 1', 'Beleginfo - Art 2', 'Beleginfo - Inhalt 2',
  'Beleginfo - Art 3', 'Beleginfo - Inhalt 3', 'Beleginfo - Art 4', 'Beleginfo - Inhalt 4', 'Beleginfo - Art 5', 'Beleginfo - Inhalt 5',
  'Beleginfo - Art 6', 'Beleginfo - Inhalt 6', 'Beleginfo - Art 7', 'Beleginfo - Inhalt 7', 'Beleginfo - Art 8', 'Beleginfo - Inhalt 8',
  'KOST1 - Kostenstelle', 'KOST2 - Kostenstelle', 'Kost-Menge', 'EU-Land u. UStID (Bestimmung)', 'EU-Steuersatz (Bestimmung)', 'Abw. Versteuerungsart',
  'Sachverhalt L+L', 'Funktionsergänzung L+L', 'BU 49 Hauptfunktionstyp', 'BU 49 Hauptfunktionsnummer', 'BU 49 Funktionsergänzung', 'Zusatzinformation - Art 1',
  'Zusatzinformation- Inhalt 1', 'Zusatzinformation - Art 2', 'Zusatzinformation- Inhalt 2', 'Zusatzinformation - Art 3', 'Zusatzinformation- Inhalt 3', 'Zusatzinformation - Art 4',
  'Zusatzinformation- Inhalt 4', 'Zusatzinformation - Art 5', 'Zusatzinformation- Inhalt 5', 'Zusatzinformation - Art 6', 'Zusatzinformation- Inhalt 6', 'Zusatzinformation - Art 7',
  'Zusatzinformation- Inhalt 7', 'Zusatzinformation - Art 8', 'Zusatzinformation- Inhalt 8', 'Zusatzinformation - Art 9', 'Zusatzinformation- Inhalt 9', 'Zusatzinformation - Art 10',
  'Zusatzinformation- Inhalt 10', 'Zusatzinformation - Art 11', 'Zusatzinformation- Inhalt 11', 'Zusatzinformation - Art 12', 'Zusatzinformation- Inhalt 12', 'Zusatzinformation - Art 13',
  'Zusatzinformation- Inhalt 13', 'Zusatzinformation - Art 14', 'Zusatzinformation- Inhalt 14', 'Zusatzinformation - Art 15', 'Zusatzinformation- Inhalt 15', 'Zusatzinformation - Art 16',
  'Zusatzinformation- Inhalt 16', 'Zusatzinformation - Art 17', 'Zusatzinformation- Inhalt 17', 'Zusatzinformation - Art 18', 'Zusatzinformation- Inhalt 18', 'Zusatzinformation - Art 19',
  'Zusatzinformation- Inhalt 19', 'Zusatzinformation - Art 20', 'Zusatzinformation- Inhalt 20', 'Stück', 'Gewicht', 'Zahlweise',
  'Forderungsart', 'Veranlagungsjahr', 'Zugeordnete Fälligkeit', 'Skontotyp', 'Auftragsnummer', 'Buchungstyp',
  'USt-Schlüssel (Anzahlungen)', 'EU-Land (Anzahlungen)', 'Sachverhalt L+L (Anzahlungen)', 'EU-Steuersatz (Anzahlungen)', 'Erlöskonto (Anzahlungen)', 'Herkunft-Kz',
  'Buchungs GUID', 'KOST-Datum', 'SEPA-Mandatsreferenz', 'Skontosperre', 'Gesellschaftername', 'Beteiligtennummer',
  'Identifikationsnummer', 'Zeichnernummer', 'Postensperre bis', 'Bezeichnung SoBil-Sachverhalt', 'Kennzeichen SoBil-Buchung', 'Festschreibung',
  'Leistungsdatum', 'Datum Zuord. Steuerperiode', 'Fälligkeit', 'Generalumkehr (GU)', 'Steuersatz', 'Land',
  'Abrechnungsreferenz', 'BVV-Position', 'EU-Land u. UStID (Ursprung)', 'EU-Steuersatz (Ursprung)', 'Abw. Skontokonto',
];

/** 1-based field numbers of the booking line that are filled. */
const F = { amount: 1, side: 2, account: 7, contra: 8, key: 9, date: 10, doc: 11, text: 14, euVatId: 40 } as const;

type DateLike = Date | string | null | undefined;

const pad = (n: number, w = 2) => String(n).padStart(w, '0');
const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

function day(d: DateLike): Date {
  return new Date(d ?? 0);
}

const ymd = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;

/** A text field: quoted, inner quotes doubled, no line breaks or control characters (spec: "Technical"). */
function text(v: string | null | undefined, max: number): string {
  const clean = (v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max);
  return `"${clean.replace(/"/g, '""')}"`;
}

/** Belegfeld 1 allows only `[\w$&%*+\-/]{0,36}`: no spaces, umlauts, dots or commas. */
export function datevDocumentField(v: string | null | undefined): string {
  return (v ?? '').replace(/[^A-Za-z0-9_$&%*+\-/]/g, '').slice(0, 36);
}

const amount = (v: number) => Math.abs(v).toFixed(2).replace('.', ',');

/** The VAT ID as DATEV wants it in "EU-Land u. UStID": country prefix plus number. */
function euVatId(country: string, dic: string | null | undefined): string {
  const id = (dic ?? '').replace(/[\s.-]/g, '').toUpperCase();
  if (!id) return '';
  const prefix = country === 'GR' ? 'EL' : country;
  return (/^[A-Z]{2}/.test(id) ? id : `${prefix}${id}`).slice(0, 15);
}

/** Fiscal year start (WJ-Beginn) for the period; the whole period must lie in that year. */
export function datevFiscalYearStart(from: Date, lastDay: Date, startMonth = 1): Date {
  const year = from.getMonth() + 1 >= startMonth ? from.getFullYear() : from.getFullYear() - 1;
  const start = new Date(year, startMonth - 1, 1);
  const next = new Date(year + 1, startMonth - 1, 1);
  if (lastDay >= next) throw new DatevError('period_spans_fiscal_years');
  return start;
}

/** EUR per document unit: 1 for EUR, else the rate stored at issue. */
function eurRate(currency: string, rate: string | number | null | undefined, ref: string): number {
  if (currency.toUpperCase() === 'EUR') return 1;
  const r = Number(rate);
  if (!rate || !Number.isFinite(r) || r <= 0) throw new DatevError('missing_exchange_rate', ref);
  return r;
}

/** The tax key of one VAT bucket of an issued document. */
export function datevRevenueKey(doc: AccountingDoc, rate: number, smallBusiness: boolean): string {
  if (smallBusiness) return DATEV_KEYS.smallBusiness;
  const buyer = (doc.contact?.addressCountry ?? '').trim().toUpperCase();
  const abroad = !!buyer && buyer !== 'DE';
  const euBusiness = abroad && isEuCountry(buyer) && !!doc.contact?.dic;
  if (doc.invoice.reverseCharge || (rate === 0 && abroad)) {
    if (!abroad) return DATEV_KEYS.domesticReverseCharge;
    // Billanta does not know goods from services; B2B services are the common case
    // (§ 3a Abs. 2 UStG). Goods to an EU business would be key 231 – the adviser re-keys those.
    if (euBusiness) return DATEV_KEYS.euService;
    if (!isEuCountry(buyer)) return DATEV_KEYS.thirdCountry;
    return '';
  }
  if (rate === 19) return DATEV_KEYS.output19;
  if (rate === 7) return DATEV_KEYS.output7;
  // Any other rate (0 % at home, an old 16 %/5 %) has no fixed key: booked without one for the adviser.
  return '';
}

/** The tax key of a received document. */
export function datevExpenseKey(e: DatevInput['expenses'][number], smallBusiness: boolean): string {
  if (smallBusiness) return '';
  const rate = Number(e.vatRate);
  if (e.reverseCharge) {
    const prefix = /^([A-Z]{2})/.exec((e.supplierDic ?? '').trim().toUpperCase())?.[1];
    const seven = rate === 7;
    if (rate !== 19 && !seven) return '';
    if (prefix && prefix !== 'DE' && isEuCountry(prefix)) return seven ? DATEV_KEYS.euServiceReceived7 : DATEV_KEYS.euServiceReceived19;
    if (prefix && prefix !== 'DE') return seven ? DATEV_KEYS.foreignReceived7 : DATEV_KEYS.foreignReceived19;
    return seven ? DATEV_KEYS.reverseChargeReceived7 : DATEV_KEYS.reverseChargeReceived19;
  }
  if (rate === 19) return DATEV_KEYS.input19;
  if (rate === 7) return DATEV_KEYS.input7;
  return '';
}

/** Line 1: the EXTF header, 31 fields as in DATEV's own example. */
export function datevHeader(o: DatevOptions, from: Date, lastDay: Date): string {
  if (!Number.isInteger(o.consultantNumber) || o.consultantNumber < 1001 || o.consultantNumber > 9_999_999) {
    throw new DatevError('datev_bad_consultant');
  }
  if (!Number.isInteger(o.clientNumber) || o.clientNumber < 1 || o.clientNumber > 99_999) throw new DatevError('datev_bad_client');
  const created = o.createdAt ?? new Date();
  const stamp = `${ymd(created)}${pad(created.getHours())}${pad(created.getMinutes())}${pad(created.getSeconds())}${pad(created.getMilliseconds(), 3)}`;
  const fy = datevFiscalYearStart(from, lastDay, o.fiscalYearStartMonth ?? 1);
  return [
    '"EXTF"', 700, 21, '"Buchungsstapel"', 13, stamp,
    '', // 7 Importiert
    '"RE"', // 8 Herkunft
    '"Billanta"', // 9 Exportiert von
    '""', // 10 Importiert von
    o.consultantNumber,
    o.clientNumber,
    ymd(fy), // 13 WJ-Beginn
    ACCOUNT_LENGTH, // 14 Sachkontenlänge
    ymd(from),
    ymd(lastDay),
    '"Billanta"', // 17 Bezeichnung
    '""', // 18 Diktatkürzel
    1, // 19 Buchungstyp: Finanzbuchführung
    0, // 20 Rechnungslegungszweck
    0, // 21 Festschreibung: left open so the adviser can still correct
    '"EUR"',
    '', '""', '', '',
    `"${o.chart === 'SKR03' ? '03' : '04'}"`, // 27 Sachkontenrahmen
    '', '', '""', '""',
  ].join(';');
}

function bookingLine(fields: Partial<Record<number, string | number>>): string {
  const cells: string[] = [];
  for (let i = 1; i <= COLUMNS.length; i++) cells.push(fields[i] == null ? '' : String(fields[i]));
  return cells.join(';');
}

const docDate = (d: Date) => `${pad(d.getDate())}${pad(d.getMonth() + 1)}`;

/**
 * The whole file as text: header, column headings, one line per VAT rate of
 * each invoice or credit note and one per expense. Encode it with
 * `encodeCp1252` before sending.
 */
export function datevBuchungsstapel(input: DatevInput, o: DatevOptions): string {
  const from = day(input.period.from);
  const lastDay = new Date(day(input.period.to).getTime() - 1);
  const accounts = ACCOUNTS[o.chart];
  const lines = [datevHeader(o, from, lastDay), COLUMNS.join(';')];

  for (const doc of input.invoices) {
    const inv = doc.invoice;
    // Proformas are no tax documents in Germany and quotes are never booked.
    if (inv.documentType !== 'invoice' && inv.documentType !== 'credit_note') continue;
    const ref = inv.invoiceNumber ?? '';
    const rate = eurRate(inv.currency, inv.exchangeRate, ref);
    const buyer = (doc.contact?.addressCountry ?? '').trim().toUpperCase();
    for (const bucket of doc.totals.byRate) {
      const gross = round2((bucket.totalWithoutVat + bucket.vatAmount) * rate);
      if (gross === 0) continue;
      const key = datevRevenueKey(doc, bucket.vatRatePercent, o.smallBusiness);
      lines.push(
        bookingLine({
          [F.amount]: amount(gross),
          // A sale debits the customer; a credit note (negative) credits it.
          [F.side]: gross > 0 ? '"S"' : '"H"',
          [F.account]: DEBTOR,
          [F.contra]: accounts.revenue,
          [F.key]: `"${key}"`,
          [F.date]: docDate(day(inv.issueDate)),
          [F.doc]: `"${datevDocumentField(ref)}"`,
          [F.text]: text(doc.contact?.legalName || ref, 60),
          [F.euVatId]: key === DATEV_KEYS.euService ? `"${euVatId(buyer, doc.contact?.dic)}"` : '',
        }),
      );
    }
  }

  for (const e of input.expenses) {
    const ref = e.documentNumber ?? '';
    // A reverse-charge expense stores the net: the key adds the VAT on both sides.
    const value = round2(Number(e.amount) * eurRate(e.currency, e.exchangeRate, ref || e.id));
    if (value === 0) continue;
    lines.push(
      bookingLine({
        [F.amount]: amount(value),
        // A purchase credits the supplier; a refund (negative) debits it.
        [F.side]: value > 0 ? '"H"' : '"S"',
        [F.account]: CREDITOR,
        [F.contra]: accounts.expense,
        [F.key]: `"${datevExpenseKey(e, o.smallBusiness)}"`,
        [F.date]: docDate(day(e.expenseDate)),
        [F.doc]: `"${datevDocumentField(ref)}"`,
        [F.text]: text(e.supplierNameRaw || e.description, 60),
      }),
    );
  }
  return lines.join('\r\n') + '\r\n';
}

/** File name DATEV expects for an import: `EXTF_` prefix. */
export const datevFileName = (label: string) => `EXTF_Buchungsstapel_${label}.csv`;

const CP1252_HIGH: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88,
  0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93,
  0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b,
  0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f,
};

/**
 * Windows-1252 bytes. A letter outside it (Czech č, Polish ł) loses its
 * accent rather than turning into a "?", which DATEV would show as is.
 */
export function encodeCp1252(s: string): Uint8Array {
  const out: number[] = [];
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (c < 0x80 || (c >= 0xa0 && c <= 0xff)) out.push(c);
    else if (CP1252_HIGH[c] != null) out.push(CP1252_HIGH[c]!);
    else {
      const base = ch.normalize('NFD').codePointAt(0)!;
      out.push(base < 0x80 ? base : 0x3f);
    }
  }
  return Uint8Array.from(out);
}
