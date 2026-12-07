import { money } from '../return-utils.js';
import type { ReturnSummaryForm } from '../types.js';

/**
 * GST return GST101A, boxes 5–15 (Inland Revenue, "Filing your GST return"
 * and the GST101A form). The form works from GST-inclusive totals and takes
 * 3/23 of them, so box 8 and box 12 can differ by cents from the GST on the
 * invoices. Adjustments (boxes 9 and 13) are left to the user.
 */
export const NZ_GST101A: ReturnSummaryForm = {
  form: 'GST101A',
  title: { en: 'GST return (GST101A)' },
  boxes: (t) => {
    const box5 = money(t.sales.standardNet + t.sales.tax + t.sales.zeroNet + t.sales.euNet);
    const box6 = money(t.sales.zeroNet + t.sales.euNet);
    const box7 = money(box5 - box6);
    const box8 = money((box7 * 3) / 23);
    const box11 = money(t.purchases.net + t.purchases.tax);
    const box12 = money((box11 * 3) / 23);
    return [
      { code: '5', label: 'Total sales and income for the period (including GST and any zero-rated supplies)', amount: box5 },
      { code: '6', label: 'Zero-rated supplies included in Box 5', amount: box6 },
      { code: '7', label: 'Subtract Box 6 from Box 5', amount: box7 },
      { code: '8', label: 'Multiply the amount in Box 7 by 3 and divide by 23', amount: box8 },
      { code: '9', label: 'Adjustments from your calculation sheet', amount: null },
      { code: '10', label: 'Total GST collected on sales and income (Box 8 plus Box 9)', amount: box8 },
      { code: '11', label: 'Total purchases and expenses (including GST), excluding any imported goods', amount: box11 },
      { code: '12', label: 'Multiply the amount in Box 11 by 3 and divide by 23', amount: box12 },
      { code: '13', label: 'Credit adjustments from your calculation sheet', amount: null },
      { code: '14', label: 'Total GST credit for purchases and expenses (Box 12 plus Box 13)', amount: box12 },
      { code: '15', label: 'Difference between Box 10 and Box 14 (GST to pay or refund)', amount: money(box8 - box12) },
    ];
  },
  portal: { title: 'Inland Revenue – myIR', url: 'https://myir.ird.govt.nz/' },
  source: { title: 'Inland Revenue – Filing and paying GST and refunds', url: 'https://www.ird.govt.nz/gst/filing-and-paying-gst-and-refunds' },
  checked: '2026-12-06',
  notes: [
    'Boxes 9 and 13 (adjustments) are left empty; boxes 10, 14 and 15 assume they are 0.',
    'Sales without a GST rate (exempt supplies) are not counted in box 5.',
    'Box 11 takes all expenses entered; leave out any for which you have no taxable supply information and any imported goods.',
  ],
};
