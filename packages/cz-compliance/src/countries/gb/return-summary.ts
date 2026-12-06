import { allSalesNet, money } from '../return-utils.js';
import type { ReturnSummaryForm } from '../types.js';

/**
 * VAT return (VAT100) boxes 1–9, labels as in VAT Notice 700/12 section 4
 * (https://www.gov.uk/guidance/how-to-fill-in-and-submit-your-vat-return-vat-notice-70012).
 * Boxes 2, 8 and 9 concern Northern Ireland goods trade with the EU, which
 * Billanta does not record, so they stay empty and boxes 3 and 5 assume 0.
 */
export const GB_VAT100: ReturnSummaryForm = {
  form: 'VAT100',
  title: { en: 'VAT return (boxes 1–9)' },
  boxes: (t) => {
    const box1 = money(t.sales.tax);
    const box4 = money(t.purchases.tax);
    return [
      { code: '1', label: 'VAT due in the period on sales and other outputs', amount: box1 },
      { code: '2', label: 'VAT due in the period on acquisitions of goods made in Northern Ireland from EU member states', amount: null },
      { code: '3', label: 'Total VAT due', amount: box1 },
      { code: '4', label: 'VAT reclaimed in the period on purchases and other inputs (including acquisitions from the EU)', amount: box4 },
      { code: '5', label: 'Net VAT to pay to HMRC or reclaim', amount: money(box1 - box4) },
      { code: '6', label: 'Total value of sales and all other outputs excluding any VAT', amount: allSalesNet(t) },
      { code: '7', label: 'The total value of purchases and all other inputs excluding any VAT', amount: money(t.purchases.net) },
      { code: '8', label: 'Total value of all supplies of goods and related costs, excluding any VAT, to EU member states', amount: null },
      { code: '9', label: 'Total value of all acquisitions of goods and related costs, excluding any VAT, from EU member states', amount: null },
    ];
  },
  portal: { title: 'GOV.UK – Send a VAT return', url: 'https://www.gov.uk/send-vat-return' },
  source: {
    title: 'HMRC VAT Notice 700/12 – How to fill in and submit your VAT return',
    url: 'https://www.gov.uk/guidance/how-to-fill-in-and-submit-your-vat-return-vat-notice-70012',
  },
  checked: '2026-12-06',
  notes: [
    'Boxes 2, 8 and 9 are for Northern Ireland goods trade with the EU and are left empty; boxes 3 and 5 assume box 2 is 0.',
    'HMRC asks for boxes 6 to 9 in whole pounds.',
    'Under Making Tax Digital the return is sent from MTD-compatible software; Billanta only prepares the figures.',
  ],
};
