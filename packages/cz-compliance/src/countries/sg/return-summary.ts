import { money } from '../return-utils.js';
import type { ReturnSummaryForm } from '../types.js';

/**
 * GST F5 boxes 1–8 (IRAS, "Filing GST returns" and the GST F5 guide).
 * Supplies to other countries are zero-rated exports, so the EU bucket goes
 * into box 2. Boxes 9 onwards (imports, MES, reverse charge, bad debt relief)
 * are left to the user.
 */
export const SG_GST_F5: ReturnSummaryForm = {
  form: 'GST F5',
  title: { en: 'GST F5 return' },
  boxes: (t) => {
    const b1 = money(t.sales.standardNet);
    const b2 = money(t.sales.zeroNet + t.sales.euNet);
    const b3 = money(t.sales.exemptNet);
    const b6 = money(t.sales.tax);
    const b7 = money(t.purchases.tax);
    return [
      { code: '1', label: 'Total value of standard-rated supplies', amount: b1 },
      { code: '2', label: 'Total value of zero-rated supplies', amount: b2 },
      { code: '3', label: 'Total value of exempt supplies', amount: b3 },
      { code: '4', label: 'Total value of (1) + (2) + (3)', amount: money(b1 + b2 + b3) },
      { code: '5', label: 'Total value of taxable purchases', amount: money(t.purchases.net) },
      { code: '6', label: 'Output tax due', amount: b6 },
      { code: '7', label: 'Less: Input tax and refunds claimed', amount: b7 },
      { code: '8', label: 'Equals: Net GST to be paid to IRAS (negative: to be claimed from IRAS)', amount: money(b6 - b7) },
    ];
  },
  portal: { title: 'IRAS – myTax Portal', url: 'https://mytax.iras.gov.sg/' },
  source: {
    title: 'IRAS – Filing GST returns',
    url: 'https://www.iras.gov.sg/taxes/goods-services-tax-(gst)/filing-gst/filing-gst-returns',
  },
  checked: '2026-12-06',
  notes: [
    'Boxes 9 onwards (imports, Major Exporter Scheme, reverse charge, bad debt relief) are not filled.',
    'Box 5 and box 7 take all expenses entered; leave out purchases you cannot claim input tax on.',
  ],
};
