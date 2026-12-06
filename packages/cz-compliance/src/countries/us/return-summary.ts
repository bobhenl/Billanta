import { money } from '../return-utils.js';
import type { ReturnSummaryBox, ReturnSummaryForm } from '../types.js';

const pct = (rate: number) => `${Number(rate.toFixed(4))} %`;

/**
 * Sales tax is filed per state, on each state's own form and schedule, so
 * there is no federal box list. The summary lists the sales and the tax per
 * rate exactly as entered on the invoices. Which states the company must
 * collect for (nexus) is the company's call; Billanta gives no nexus advice.
 */
export const US_SALES_TAX_SUMMARY: ReturnSummaryForm = {
  form: 'Sales tax',
  title: { en: 'Sales tax by rate as entered' },
  boxes: (t) => {
    const rows: ReturnSummaryBox[] = [];
    const sorted = [...t.byRate].sort((a, b) => (a.rate ?? -1) - (b.rate ?? -1));
    for (const r of sorted) {
      if (r.rate == null || r.rate === 0) {
        rows.push({ code: r.rate == null ? '–' : '0 %', label: 'Sales without sales tax', amount: money(r.net) });
        continue;
      }
      rows.push({ code: `${pct(r.rate)} net`, label: `Taxable sales at ${pct(r.rate)}`, amount: money(r.net) });
      rows.push({ code: `${pct(r.rate)} tax`, label: `Sales tax charged at ${pct(r.rate)}`, amount: money(r.tax) });
    }
    rows.push({ code: 'Total net', label: 'Gross sales excluding sales tax', amount: money(t.byRate.reduce((s, r) => s + r.net, 0)) });
    rows.push({ code: 'Total tax', label: 'Sales tax charged', amount: money(t.byRate.reduce((s, r) => s + r.tax, 0)) });
    return rows;
  },
  portal: { title: 'USA.gov – State taxes', url: 'https://www.usa.gov/state-taxes' },
  source: { title: 'Streamlined Sales Tax Governing Board', url: 'https://www.streamlinedsalestax.org/' },
  checked: '2026-12-06',
  notes: [
    'Billanta does not store the state per invoice line, so sales are grouped by the rate entered. Split them by state yourself if you collect for more than one state.',
    'Each state has its own return, due dates and filing portal. Billanta gives no advice on where you have to collect sales tax (nexus).',
  ],
};
