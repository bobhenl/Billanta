/**
 * The period totals a country pack's return summary (GB VAT100, AU BAS,
 * NZ GST101A, …) is mapped from, out of the same issued documents and
 * expenses the CZ / SK VAT filings use, in the company's home currency.
 *
 * What the data model can tell apart is all it can tell: a 0 % line is
 * zero-rated unless the document is reverse charge, then it counts as a
 * cross-border reverse-charge supply. Exempt sales cannot be told from
 * zero-rated ones (no exemption code per line), so `exemptNet` stays 0 and
 * the page says so. Credit notes carry negative amounts and reduce the totals.
 */
import { type ReturnPeriodTotals, type ReturnSummaryBox, type ReturnSummaryForm } from "@faktur/cz-compliance";
import { round2 } from "../invoices/invoice-total.util";

export interface PackIssuedDoc {
  parts: readonly { ratePercent: number; base: number; vat: number }[];
  reverseCharge: boolean;
}

export interface PackExpense {
  /** Amount in the home currency as entered (gross, or the base for reverse charge). */
  amount: number;
  ratePercent: number;
  reverseCharge: boolean;
}

export interface PackReturnTotals extends ReturnPeriodTotals {
  /** Reverse-charge purchases: their self-assessed tax is in neither total, the user adds it by hand. */
  reverseChargePurchases: number;
}

export function packReturnTotals(issued: readonly PackIssuedDoc[], expenses: readonly PackExpense[]): PackReturnTotals {
  const sales = { standardNet: 0, tax: 0, zeroNet: 0, exemptNet: 0, euNet: 0 };
  const rates = new Map<number, { net: number; tax: number }>();
  for (const doc of issued) {
    for (const p of doc.parts) {
      if (p.ratePercent > 0) {
        sales.standardNet += p.base;
        sales.tax += p.vat;
      } else if (doc.reverseCharge) sales.euNet += p.base;
      else sales.zeroNet += p.base;
      const r = rates.get(p.ratePercent) ?? { net: 0, tax: 0 };
      r.net += p.base;
      r.tax += p.vat;
      rates.set(p.ratePercent, r);
    }
  }
  const purchases = { net: 0, tax: 0 };
  let reverseChargePurchases = 0;
  for (const e of expenses) {
    if (e.reverseCharge) {
      // The supplier charged no tax: the amount is the base.
      purchases.net += e.amount;
      reverseChargePurchases++;
      continue;
    }
    const base = e.ratePercent > 0 ? e.amount / (1 + e.ratePercent / 100) : e.amount;
    purchases.net += base;
    purchases.tax += e.amount - base;
  }
  const r2 = <T extends Record<string, number>>(o: T) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, round2(v)])) as T;
  return {
    sales: r2(sales),
    purchases: r2(purchases),
    byRate: [...rates.entries()].sort((a, b) => b[0] - a[0]).map(([rate, v]) => ({ rate, net: round2(v.net), tax: round2(v.tax) })),
    reverseChargePurchases,
  };
}

function cell(v: string): string {
  // A label starting like a formula is defused; negative amounts stay numbers.
  const safe = /^[=+@]|^-(?!\d)/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/**
 * The summary as CSV: box, label, amount, then the form's source and portal.
 * Comma-separated with a dot decimal, as spreadsheets in English-speaking
 * locales expect (the CZ exports use semicolons).
 */
export function packReturnCsv(form: ReturnSummaryForm, boxes: readonly ReturnSummaryBox[], label: string): string {
  const rows: string[][] = [
    ["Form", form.form, label],
    ["Box", "Label", "Amount"],
    ...boxes.map((b) => [b.code, b.label, b.amount == null ? "" : b.amount.toFixed(2)]),
    [],
    ["Source", form.source.url],
    ["File at", form.portal.url],
  ];
  return "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
