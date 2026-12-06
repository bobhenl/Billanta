import type { ReturnPeriodTotals } from './types.js';

/** Two decimals, half away from zero, like the invoice totals. */
export const money = (n: number): number => {
  const r = Math.round(Math.abs(n) * 100 + 1e-9) / 100;
  return n < 0 ? -r : r;
};

/** Every output excluding tax: taxable, zero-rated, exempt and EU supplies. */
export const allSalesNet = (t: ReturnPeriodTotals): number =>
  money(t.sales.standardNet + t.sales.zeroNet + t.sales.exemptNet + t.sales.euNet);
