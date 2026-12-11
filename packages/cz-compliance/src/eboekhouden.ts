import type { AccountingDoc, AccountingExpense } from './accounting-xml.js';
import { isEuCountry } from './vat-status.js';

/*
 * e-Boekhouden.nl "Mutaties importeren" (Beheer → Inrichting → Mutaties
 * importeren): one row per invoice line, the person assigns each column to a
 * field in the import screen, so the column order is free.
 *
 * Sources (public):
 * - Handleiding Mutaties importeren v1.1:
 *   https://cdn.e-boekhouden.nl/handleiding/Handleiding_Mutaties_importeren.pdf
 *   (accepted fields, date formats, mutation kinds and the BTW codes below)
 * - Its sample file https://secure.e-boekhouden.nl/handleiding/voorbeeldbestand.xlsx:
 *   column headings and the accounts used here (1300 debiteuren, 8000 omzet,
 *   1700 for a received invoice against 7000 inkopen).
 *
 * Not documented, so left to the import screen: "Relatie" must be the code of
 * a relation that already exists in e-Boekhouden, which Billanta cannot know;
 * the column stays empty and the name goes into "Omschrijving". Rows of one
 * invoice share the Factuurnummer, which e-Boekhouden merges into one mutation
 * only together with the same Relatie.
 */

export const EBOEKHOUDEN_COLUMNS = [
  'Datum', 'Soort', 'Rekening', 'Omschrijving', 'Boekstuk', 'Bedrag excl', 'BTW-code',
  'BTW-bedrag', 'Bedrag incl', 'Tegenrekening', 'Relatie', 'Factuurnummer', 'Betalingstermijn',
] as const;

export type EboekhoudenCell = string | number;

export interface EboekhoudenInput {
  invoices: AccountingDoc[];
  expenses: (AccountingExpense & { supplierDic?: string | null; exchangeRate?: string | number | null })[];
  /** Kleineondernemersregeling (KOR, Wet OB art. 25): no VAT on sales or purchases. */
  smallBusiness: boolean;
}

export class EboekhoudenError extends Error {
  constructor(
    readonly code: 'missing_exchange_rate',
    readonly detail?: string,
  ) {
    super(detail ? `${code}: ${detail}` : code);
  }
}

const ACCOUNTS = { debtors: 1300, revenue: 8000, creditors: 1700, purchases: 7000 } as const;

type DateLike = Date | string | null | undefined;
const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

/** D-M-JJJJ, the first date format the manual lists. */
function nlDate(d: DateLike): string {
  const x = new Date(d ?? 0);
  return `${x.getDate()}-${x.getMonth() + 1}-${x.getFullYear()}`;
}

/** Days from the document date to the due date, or empty. */
function termDays(from: DateLike, due: DateLike): EboekhoudenCell {
  if (!from || !due) return '';
  const days = Math.round((new Date(due).getTime() - new Date(from).getTime()) / 86_400_000);
  return days >= 0 ? days : '';
}

function eurRate(currency: string, rate: string | number | null | undefined, ref: string): number {
  if (currency.toUpperCase() === 'EUR') return 1;
  const r = Number(rate);
  if (!rate || !Number.isFinite(r) || r <= 0) throw new EboekhoudenError('missing_exchange_rate', ref);
  return r;
}

const clip = (s: string | null | undefined, max: number) => (s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max);

/** BTW code of one rate on an issued invoice (Wet OB art. 9, 12 lid 3, Tabel II). */
export function eboekhoudenSalesCode(doc: AccountingDoc, rate: number, smallBusiness: boolean): string {
  if (smallBusiness) return 'GEEN';
  const buyer = (doc.contact?.addressCountry ?? '').trim().toUpperCase();
  const abroad = !!buyer && buyer !== 'NL';
  if (doc.invoice.reverseCharge || (rate === 0 && abroad)) {
    if (!abroad) return 'VERL_VERK';
    // Billanta does not know goods from services; services to EU businesses are the common case.
    if (isEuCountry(buyer)) return 'BI_EU_VERK_D';
    return 'BU_EU_VERK';
  }
  if (rate === 21) return 'HOOG_VERK_21';
  if (rate === 9) return 'LAAG_VERK_9';
  if (rate === 6) return 'LAAG_VERK';
  return 'GEEN';
}

/** BTW code of a received invoice. */
export function eboekhoudenPurchaseCode(e: EboekhoudenInput['expenses'][number], smallBusiness: boolean): string {
  if (smallBusiness) return 'GEEN';
  const rate = Number(e.vatRate);
  if (e.reverseCharge) {
    const prefix = /^([A-Z]{2})/.exec((e.supplierDic ?? '').trim().toUpperCase())?.[1];
    if (prefix && prefix !== 'NL') return isEuCountry(prefix) ? 'BI_EU_INK' : 'BU_EU_INK';
    return rate === 6 ? 'VERL_INK_L' : 'VERL_INK';
  }
  if (rate === 21) return 'HOOG_INK_21';
  if (rate === 9) return 'LAAG_INK_9';
  if (rate === 6) return 'LAAG_INK';
  return 'GEEN';
}

/** The sheet: a heading row, then one row per VAT rate of each document and one per expense. */
export function eboekhoudenRows(input: EboekhoudenInput): EboekhoudenCell[][] {
  const rows: EboekhoudenCell[][] = [[...EBOEKHOUDEN_COLUMNS]];
  for (const doc of input.invoices) {
    const inv = doc.invoice;
    if (inv.documentType !== 'invoice' && inv.documentType !== 'credit_note') continue;
    const number = inv.invoiceNumber ?? '';
    const rate = eurRate(inv.currency, inv.exchangeRate, number);
    for (const b of doc.totals.byRate) {
      const net = round2(b.totalWithoutVat * rate);
      const vat = round2(b.vatAmount * rate);
      if (net === 0 && vat === 0) continue;
      rows.push([
        nlDate(inv.issueDate),
        'Factuur verstuurd',
        ACCOUNTS.debtors,
        clip(doc.contact?.legalName || number, 200),
        clip(number, 50),
        net,
        eboekhoudenSalesCode(doc, b.vatRatePercent, input.smallBusiness),
        vat,
        round2(net + vat),
        ACCOUNTS.revenue,
        '',
        clip(number, 50),
        termDays(inv.issueDate, inv.dueDate),
      ]);
    }
  }
  for (const e of input.expenses) {
    const ref = e.documentNumber ?? '';
    const fx = eurRate(e.currency, e.exchangeRate, ref || e.id);
    const total = round2(Number(e.amount) * fx);
    if (total === 0) continue;
    // A reverse-charge expense stores the net; e-Boekhouden adds the shifted VAT from the code.
    const rate = e.reverseCharge || input.smallBusiness ? 0 : Number(e.vatRate);
    const net = round2(total / (1 + rate / 100));
    rows.push([
      nlDate(e.expenseDate),
      'Factuur ontvangen',
      ACCOUNTS.creditors,
      clip([e.supplierNameRaw, e.description].filter(Boolean).join(' – '), 200),
      clip(ref, 50),
      net,
      eboekhoudenPurchaseCode(e, input.smallBusiness),
      round2(total - net),
      total,
      ACCOUNTS.purchases,
      '',
      clip(ref, 50),
      termDays(e.expenseDate, e.dueDate),
    ]);
  }
  return rows;
}
