import { allSalesNet, money } from '../return-utils.js';
import type { ReturnSummaryForm } from '../types.js';

/**
 * Simpler BAS: the default for small businesses under AUD 10 million GST
 * turnover reports only G1, 1A and 1B (ATO – GST reporting methods). G1 may
 * be GST-inclusive or exclusive as long as the BAS says which; Billanta gives
 * the GST-inclusive figure.
 */
export const AU_BAS: ReturnSummaryForm = {
  form: 'BAS',
  title: { en: 'Business activity statement – GST (Simpler BAS)' },
  boxes: (t) => [
    { code: 'G1', label: 'Total sales', amount: money(allSalesNet(t) + t.sales.tax) },
    { code: '1A', label: 'GST on sales', amount: money(t.sales.tax) },
    { code: '1B', label: 'GST on purchases', amount: money(t.purchases.tax) },
  ],
  portal: { title: 'ATO – Online services for business', url: 'https://onlineservices.ato.gov.au/business/' },
  source: {
    title: 'ATO – GST reporting methods',
    url: 'https://www.ato.gov.au/businesses-and-organisations/preparing-lodging-and-paying/business-activity-statements-bas/goods-and-services-tax-gst/gst-reporting-methods',
  },
  checked: '2026-12-06',
  notes: [
    'G1 is GST-inclusive: answer "Yes" to "Does the amount shown at G1 include GST?".',
    'The full reporting method (G2, G3, G10, G11) for AUD 10 million GST turnover and more is not covered. PAYG labels are not covered.',
  ],
};
