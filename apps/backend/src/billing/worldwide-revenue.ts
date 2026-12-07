import type { PlatformSale } from "./ec-sales-list";

/**
 * The Swiss VAT watch (docs/legal/selling-abroad.md, P2 #15). A foreign
 * provider of electronic services to non-registered Swiss or Liechtenstein
 * buyers must register for Swiss VAT once its worldwide turnover reaches
 * CHF 100,000 (Art. 10 Abs. 2 MWSTG; ESTV, "VAT liability of foreign
 * companies"). This adds up Billanta's own sales over the last 12 months in
 * CHF so the owner sees it coming; at about CHF 80,000 the choice is to
 * register (with a Swiss fiscal representative) or to sell in CH / LI only
 * to MWST-registered buyers.
 *
 * It is an estimate, not a tax figure: every sale is converted at the ČNB
 * rates of its payment day (currency to CZK, then CZK to CHF), and it only
 * sees what platform_ec_sales_list returns (Stripe invoices and paid
 * proformas, not GoPay, and none of the owner's other business income).
 */
export const CH_VAT_THRESHOLD_CHF = 100_000;
export const CH_VAT_WARN_CHF = 80_000;

const MINOR_DIGITS: Record<string, number> = { JPY: 0, HUF: 2 };

export interface WorldwideRevenue {
  from: string;
  to: string;
  totalChf: number;
  thresholdChf: number;
  warnAtChf: number;
  /** "ok" below the warning line, "warn" from it, "over" at or above the threshold. */
  status: "ok" | "warn" | "over";
  sales: number;
  /** CHF per buyer country, largest first. */
  byCountry: { country: string; chf: number; sales: number }[];
  /** Sales left out because a ČNB rate was missing; the total is too low by these. */
  missingRate: string[];
}

/** The 12 months up to `now`: the same day and time a year before, to now. */
export function last12Months(now: Date): { from: Date; to: Date } {
  const from = new Date(now);
  from.setUTCFullYear(from.getUTCFullYear() - 1);
  return { from, to: now };
}

/** `rateOf(currency, day)` gives CZK per unit (getCnbRate; CZK is 1). */
export async function worldwideRevenueChf(
  sales: PlatformSale[],
  range: { from: Date; to: Date },
  rateOf: (currency: string, date: Date) => Promise<number | null>,
): Promise<WorldwideRevenue> {
  let total = 0;
  const countries = new Map<string, { chf: number; sales: number }>();
  const missingRate: string[] = [];
  for (const sale of sales) {
    const currency = sale.currency.toUpperCase();
    const day = new Date(sale.paid_at);
    const [toCzk, chfInCzk] = await Promise.all([rateOf(currency, day), rateOf("CHF", day)]);
    if (toCzk == null || !chfInCzk) {
      missingRate.push(sale.ref);
      continue;
    }
    const amount = Number(sale.amount_minor) / 10 ** (MINOR_DIGITS[currency] ?? 2);
    const chf = (amount * toCzk) / chfInCzk;
    total += chf;
    const country = (sale.buyer_country ?? sale.tenant_country ?? "").toUpperCase() || "?";
    const row = countries.get(country) ?? { chf: 0, sales: 0 };
    row.chf += chf;
    row.sales += 1;
    countries.set(country, row);
  }
  const round = (n: number) => Math.round(n * 100) / 100;
  const totalChf = round(total);
  return {
    from: range.from.toISOString(),
    to: range.to.toISOString(),
    totalChf,
    thresholdChf: CH_VAT_THRESHOLD_CHF,
    warnAtChf: CH_VAT_WARN_CHF,
    status: totalChf >= CH_VAT_THRESHOLD_CHF ? "over" : totalChf >= CH_VAT_WARN_CHF ? "warn" : "ok",
    sales: sales.length - missingRate.length,
    byCountry: [...countries.entries()]
      .map(([country, r]) => ({ country, chf: round(r.chf), sales: r.sales }))
      .sort((a, b) => b.chf - a.chf || a.country.localeCompare(b.country)),
    missingRate,
  };
}
