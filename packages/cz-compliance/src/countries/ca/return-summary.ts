import { allSalesNet, money } from '../return-utils.js';
import type { ReturnSummaryForm } from '../types.js';

/**
 * GST/HST return lines 101–109 (CRA guide RC4022, "Completing your GST/HST
 * return"). Line 101 is sales and other revenue without GST/HST and PST,
 * zero-rated and exempt supplies included. Adjustments (lines 104 and 107)
 * are left to the user. The Québec QST return is separate and not covered.
 */
export const CA_GST34: ReturnSummaryForm = {
  form: 'GST34',
  title: { en: 'GST/HST return', fr: 'Déclaration de TPS/TVH' },
  boxes: (t) => {
    const l103 = money(t.sales.tax);
    const l106 = money(t.purchases.tax);
    return [
      { code: '101', label: 'Sales and other revenue', amount: allSalesNet(t) },
      { code: '103', label: 'GST/HST collected or collectible', amount: l103 },
      { code: '104', label: 'Adjustments', amount: null },
      { code: '105', label: 'Total GST/HST and adjustments for period (add lines 103 and 104)', amount: l103 },
      { code: '106', label: 'Input tax credits (ITCs) for the current period', amount: l106 },
      { code: '107', label: 'Adjustments', amount: null },
      { code: '108', label: 'Total ITCs and adjustments (add lines 106 and 107)', amount: l106 },
      { code: '109', label: 'Net tax (subtract line 108 from line 105)', amount: money(l103 - l106) },
    ];
  },
  portal: {
    title: 'CRA – GST/HST NETFILE and My Business Account',
    url: 'https://www.canada.ca/en/revenue-agency/services/e-services/digital-services-businesses/gst-hst-netfile.html',
  },
  source: {
    title: 'CRA – RC4022 General Information for GST/HST Registrants',
    url: 'https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/rc4022/general-information-gst-hst-registrants.html',
  },
  checked: '2026-12-06',
  notes: [
    'Lines 104 and 107 (adjustments) are left empty; lines 105, 108 and 109 assume they are 0.',
    'Line 106 takes the tax on all expenses entered; claim only ITCs you have the supporting documents for.',
    'Provincial sales tax (BC, SK, MB) and Québec QST are filed separately.',
  ],
};
