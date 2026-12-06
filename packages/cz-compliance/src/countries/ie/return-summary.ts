import { money } from '../return-utils.js';
import type { ReturnSummaryForm } from '../types.js';

/**
 * VAT3 return boxes (Revenue, "Completing a VAT3 return"). Billanta records
 * EU sales as one amount without a goods / services split, so E1 and ES1 are
 * left to the user, like the acquisition boxes and postponed accounting.
 */
export const IE_VAT3: ReturnSummaryForm = {
  form: 'VAT3',
  title: { en: 'VAT3 return' },
  boxes: (t) => {
    const net = money(t.sales.tax - t.purchases.tax);
    return [
      { code: 'T1', label: 'VAT on Sales', amount: money(t.sales.tax) },
      { code: 'T2', label: 'VAT on Purchases', amount: money(t.purchases.tax) },
      { code: 'T3', label: 'Net Payable', amount: net > 0 ? net : 0 },
      { code: 'T4', label: 'Net Repayable', amount: net < 0 ? -net : 0 },
      { code: 'E1', label: 'Intra-EU supplies of goods', amount: null },
      { code: 'E2', label: 'Intra-EU acquisitions of goods', amount: null },
      { code: 'ES1', label: 'Intra-EU supply of services', amount: null },
      { code: 'ES2', label: 'Intra-EU acquisition of services', amount: null },
      { code: 'PA1', label: 'Postponed accounting', amount: null },
    ];
  },
  portal: { title: 'Revenue Online Service (ROS)', url: 'https://www.ros.ie/' },
  source: {
    title: 'Revenue – Completing a VAT3 return',
    url: 'https://www.revenue.ie/en/vat/accounting-for-vat/how-to-account-for-value-added-tax/completing-vat3-return.aspx',
  },
  checked: '2026-12-06',
  notes: [
    'E1, E2, ES1, ES2 and PA1 are left empty: split your EU sales into goods (E1) and services (ES1) yourself, and add EU purchases and postponed import VAT.',
    'T2 takes the VAT on all expenses entered; deduct only VAT you hold valid invoices for.',
  ],
};
