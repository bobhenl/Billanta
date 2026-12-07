import { isEuCountry } from "@faktur/cz-compliance";

/**
 * Souhrnné hlášení (EC Sales List) of Billanta's own sales. An identified
 * person that supplies a service with the place of supply in another member
 * state under § 9 odst. 1 ZDPH files it for every month with such a supply
 * (§ 102 odst. 1 písm. d) and odst. 3 ZDPH), by the 25th of the next month.
 * One line per buyer VAT ID, "kód plnění" 3 (services, § 102 odst. 1 písm. d)),
 * the number of supplies and their value in whole CZK. A foreign currency is
 * converted at the ČNB rate of the day the supply was paid, which for a
 * subscription paid upfront is when the supply counts as made (§ 24a odst. 1
 * ZDPH: supply or payment, whichever comes first); see
 * docs/legal/selling-abroad.md for the open question on this.
 */
export type PlatformSale = {
  source: string;
  ref: string;
  tenant_id: string;
  company_name: string;
  tenant_country: string;
  paid_at: string | Date;
  currency: string;
  amount_minor: number | string;
  buyer_country: string | null;
  buyer_vat_id: string | null;
};

export interface EcSalesListLine {
  /** Member state code as the form wants it: EL for Greece. */
  country: string;
  /** VAT number without the country prefix. */
  vatNumber: string;
  supplyCode: 3;
  count: number;
  valueCzk: number;
  refs: string[];
}

export interface EcSalesListIssue {
  ref: string;
  companyName: string;
  reason: "missing_vat_id" | "vat_id_country_differs" | "missing_rate";
}

const MINOR_DIGITS: Record<string, number> = { JPY: 0, HUF: 2 };

function memberState(country: string | null | undefined): string {
  const c = (country ?? "").trim().toUpperCase();
  return c === "GR" ? "EL" : c;
}

/** Only sales to a company in another EU state belong in the list; CZ buyers and buyers outside the EU never do. */
export function belongsInEcSalesList(sale: Pick<PlatformSale, "buyer_country" | "tenant_country">): boolean {
  const c = memberState(sale.buyer_country ?? sale.tenant_country);
  return c !== "CZ" && isEuCountry(c);
}

/**
 * Groups the month's sales into list lines. `rateOf(currency, paidAt)` gives
 * CZK per unit (getCnbRate). A sale that can't be placed (no VAT ID, no rate)
 * is listed as an issue for a person to fix, never guessed.
 */
export async function ecSalesList(
  sales: PlatformSale[],
  rateOf: (currency: string, date: Date) => Promise<number | null>,
): Promise<{ lines: EcSalesListLine[]; issues: EcSalesListIssue[] }> {
  const lines = new Map<string, EcSalesListLine & { valueExact: number }>();
  const issues: EcSalesListIssue[] = [];
  for (const sale of sales) {
    if (!belongsInEcSalesList(sale)) continue;
    const country = memberState(sale.buyer_country ?? sale.tenant_country);
    const vat = (sale.buyer_vat_id ?? "").replace(/[\s.-]/g, "").toUpperCase();
    if (!vat) {
      issues.push({ ref: sale.ref, companyName: sale.company_name, reason: "missing_vat_id" });
      continue;
    }
    const prefix = memberState(vat.slice(0, 2));
    const hasPrefix = /^[A-Z]{2}/.test(vat);
    if (hasPrefix && prefix !== country) {
      issues.push({ ref: sale.ref, companyName: sale.company_name, reason: "vat_id_country_differs" });
      continue;
    }
    const vatNumber = hasPrefix ? vat.slice(2) : vat;
    const currency = sale.currency.toUpperCase();
    const rate = await rateOf(currency, new Date(sale.paid_at));
    if (rate == null) {
      issues.push({ ref: sale.ref, companyName: sale.company_name, reason: "missing_rate" });
      continue;
    }
    const amount = Number(sale.amount_minor) / 10 ** (MINOR_DIGITS[currency] ?? 2);
    const key = `${country}${vatNumber}`;
    const line = lines.get(key) ?? { country, vatNumber, supplyCode: 3 as const, count: 0, valueCzk: 0, valueExact: 0, refs: [] };
    line.count += 1;
    line.valueExact += amount * rate;
    line.refs.push(sale.ref);
    lines.set(key, line);
  }
  return {
    lines: [...lines.values()]
      .map(({ valueExact, ...l }) => ({ ...l, valueCzk: Math.round(valueExact) }))
      .sort((a, b) => a.country.localeCompare(b.country) || a.vatNumber.localeCompare(b.vatNumber)),
    issues,
  };
}

/** CSV for the accountant or for typing into EPO; semicolons, as Czech Excel opens them. */
export function ecSalesListCsv(month: string, result: { lines: EcSalesListLine[]; issues: EcSalesListIssue[] }): string {
  const rows = [["month", "country", "vat_number", "supply_code", "count", "value_czk", "refs"].join(";")];
  for (const l of result.lines) rows.push([month, l.country, l.vatNumber, l.supplyCode, l.count, l.valueCzk, l.refs.join(" ")].join(";"));
  for (const i of result.issues) rows.push([month, "", "", "", "", "", `${i.reason}: ${i.ref} ${i.companyName.replace(/[;\r\n]/g, " ")}`].join(";"));
  return rows.join("\r\n") + "\r\n";
}

/** Midnight starting the 1st of a month in Prague, as an instant. */
function pragueMonthStart(y: number, month0: number): Date {
  const utc = Date.UTC(y, month0, 1);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Prague", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(new Date(utc))
      .map((p) => [p.type, p.value]),
  );
  // Prague wall time at UTC midnight minus UTC midnight is the offset (1 or 2 hours).
  const offset = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute)) - utc;
  return new Date(utc - offset);
}

/** "2026-11" -> the month's bounds in Prague time, or null for anything else. */
export function monthRange(month: string | undefined): { from: Date; to: Date } | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month ?? "");
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  return { from: pragueMonthStart(y, mo - 1), to: pragueMonthStart(y, mo) };
}
