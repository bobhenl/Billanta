/**
 * Pack deadline titles in a form the app can translate. A pack's own
 * `title` is free text in the country's language and English, which reads
 * as English on a Czech or Slovak page. Here each kind is split into what
 * is filed or paid (`form`), how often, and which filers or method the date
 * belongs to (`variant`); the app translates those words and prints the
 * official local term (`native`) as is, e.g. "Přiznání k DPH
 * (MWST-Abrechnung), čtvrtletně – efektivní metoda (výchozí)".
 *
 * Keyed like the dashboard keys (`<cc>.<kind>`). A kind missing here falls
 * back to the pack's own title; a test keeps every open country covered.
 * Native terms never contain brackets, so the printed title has no nested
 * ones.
 */

export const PACK_DEADLINE_FORMS = [
  'vat_return',
  'vat_return_payment',
  'vat_advance_return',
  'vat_payment',
  'vat_prepayment',
  'vat_special_prepayment',
  'vat_annual_summary',
  'ec_sales_list',
  'invoice_register',
  'income_tax_prepayment',
  'income_tax_return',
  'income_tax_payment',
  'income_tax_return_payment',
  'income_tax_update',
  'income_tax_registration',
  'annual_tax_returns',
  'corporate_tax_return',
  'corporate_and_vat_return',
  'partnership_return',
  'employer_return',
  'wage_statements',
  'contractor_payments',
] as const;
export type PackDeadlineForm = (typeof PACK_DEADLINE_FORMS)[number];

export const PACK_DEADLINE_FREQUENCIES = ['monthly', 'bimonthly', 'quarterly', 'half_yearly', 'annual'] as const;
export type PackDeadlineFrequency = (typeof PACK_DEADLINE_FREQUENCIES)[number];

export const PACK_DEADLINE_VARIANTS = [
  'effective_method',
  'flat_rate_method',
  'permanent_extension',
  'without_adviser',
  'efiling',
  'paper',
  'annual_filers',
  'eu_trade',
  'self_employed',
  'standard_option',
  'second_instalment',
  'march_year_end',
  'december_year_end',
  'final_1',
  'final_2',
  'preliminary_1',
  'preliminary_2',
] as const;
export type PackDeadlineVariant = (typeof PACK_DEADLINE_VARIANTS)[number];

export interface PackDeadlineLabel {
  form: PackDeadlineForm;
  /** The official local name of the form or tax, printed untranslated. */
  native?: string;
  frequency?: PackDeadlineFrequency;
  /** The title names the tax year, the year before the deadline (annual returns). */
  previousYear?: true;
  variant?: PackDeadlineVariant;
  /** The official local name of the variant (Saldosteuersatz, Dauerfristverlängerung). */
  variantNative?: string;
  /** The pack's `appliesTo` only repeats the variant, so no separate note is shown. */
  noNote?: true;
}

type L = PackDeadlineLabel;
const swissVat: Record<string, L> = {
  vat_return_quarterly: { form: 'vat_return', native: 'MWST-Abrechnung', frequency: 'quarterly', variant: 'effective_method', noNote: true },
  vat_return_semiannual: { form: 'vat_return', native: 'MWST-Abrechnung', frequency: 'half_yearly', variant: 'flat_rate_method', variantNative: 'Saldosteuersatz', noNote: true },
};

const LABELS: Record<string, Record<string, L>> = {
  at: {
    vat_return_monthly: { form: 'vat_advance_return', native: 'Umsatzsteuervoranmeldung', frequency: 'monthly' },
    vat_return_quarterly: { form: 'vat_advance_return', native: 'Umsatzsteuervoranmeldung', frequency: 'quarterly' },
    ec_sales_list: { form: 'ec_sales_list', native: 'Zusammenfassende Meldung', frequency: 'monthly' },
    ec_sales_list_quarterly: { form: 'ec_sales_list', native: 'Zusammenfassende Meldung', frequency: 'quarterly' },
    income_tax_prepayment: { form: 'income_tax_prepayment', native: 'Einkommensteuer-Vorauszahlung', frequency: 'quarterly' },
    annual_returns: { form: 'annual_tax_returns', native: 'Steuererklärungen', previousYear: true, variant: 'efiling', variantNative: 'FinanzOnline' },
  },
  au: {
    bas_monthly: { form: 'vat_return_payment', native: 'BAS', frequency: 'monthly' },
    bas_quarterly: { form: 'vat_return_payment', native: 'BAS', frequency: 'quarterly' },
    payg_instalment_annual: { form: 'income_tax_prepayment', native: 'PAYG instalment', frequency: 'annual' },
    income_tax_return: { form: 'income_tax_return', native: 'Individual tax return', variant: 'without_adviser' },
    income_tax_payment: { form: 'income_tax_payment', variant: 'without_adviser' },
  },
  ca: {
    gst_hst_instalment: { form: 'vat_prepayment', variant: 'annual_filers' },
    gst_hst_monthly: { form: 'vat_return_payment', frequency: 'monthly' },
    gst_hst_quarterly: { form: 'vat_return_payment', frequency: 'quarterly' },
    gst_hst_annual_payment: { form: 'vat_payment', variant: 'annual_filers' },
    gst_hst_annual_return: { form: 'vat_return', variant: 'annual_filers' },
    income_tax_instalment: { form: 'income_tax_prepayment', native: 'instalment' },
    income_tax_balance: { form: 'income_tax_payment', native: 'balance owing' },
    t1_return_self_employed: { form: 'income_tax_return', native: 'T1', variant: 'self_employed' },
  },
  ch: swissVat,
  li: swissVat,
  cy: {
    vat_return: { form: 'vat_return_payment', frequency: 'quarterly' },
    ec_sales_list: { form: 'ec_sales_list', native: 'VIES', frequency: 'monthly' },
    provisional_tax: { form: 'income_tax_prepayment', native: 'provisional tax' },
  },
  de: {
    vat_return_monthly: { form: 'vat_advance_return', native: 'Umsatzsteuer-Voranmeldung', frequency: 'monthly' },
    vat_return_monthly_extended: {
      form: 'vat_advance_return',
      native: 'Umsatzsteuer-Voranmeldung',
      frequency: 'monthly',
      variant: 'permanent_extension',
      variantNative: 'Dauerfristverlängerung',
    },
    vat_return_quarterly: { form: 'vat_advance_return', native: 'Umsatzsteuer-Voranmeldung', frequency: 'quarterly' },
    vat_return_quarterly_extended: {
      form: 'vat_advance_return',
      native: 'Umsatzsteuer-Voranmeldung',
      frequency: 'quarterly',
      variant: 'permanent_extension',
      variantNative: 'Dauerfristverlängerung',
    },
    vat_special_prepayment: { form: 'vat_special_prepayment', native: 'Sondervorauszahlung', frequency: 'annual' },
    ec_sales_list: { form: 'ec_sales_list', native: 'Zusammenfassende Meldung', frequency: 'monthly' },
    ec_sales_list_quarterly: { form: 'ec_sales_list', native: 'Zusammenfassende Meldung', frequency: 'quarterly' },
    income_tax_prepayment: { form: 'income_tax_prepayment', native: 'Einkommensteuer-Vorauszahlung', frequency: 'quarterly' },
    annual_returns: { form: 'annual_tax_returns', native: 'Steuererklärungen', previousYear: true, variant: 'without_adviser' },
  },
  dk: {
    b_tax: { form: 'income_tax_prepayment', native: 'B-skat', frequency: 'monthly' },
    vat_return_monthly: { form: 'vat_return', native: 'momsangivelse', frequency: 'monthly' },
    vat_return_quarterly: { form: 'vat_return', native: 'momsangivelse', frequency: 'quarterly' },
    vat_return_half_yearly: { form: 'vat_return', native: 'momsangivelse', frequency: 'half_yearly' },
    ec_sales_list: { form: 'ec_sales_list', native: 'EU-salg uden moms', frequency: 'monthly' },
  },
  ee: {
    vat_return_monthly: { form: 'vat_return', native: 'KMD, KMD INF', frequency: 'monthly' },
    ec_sales_list: { form: 'ec_sales_list', native: 'VD', frequency: 'monthly' },
  },
  fi: {
    vat_return_monthly: { form: 'vat_return', native: 'arvonlisäveroilmoitus', frequency: 'monthly' },
    vat_return_quarterly: { form: 'vat_return', native: 'arvonlisäveroilmoitus', frequency: 'quarterly' },
    vat_return_annual: { form: 'vat_return', native: 'arvonlisäveroilmoitus', frequency: 'annual' },
    ec_sales_list: { form: 'ec_sales_list', native: 'yhteenvetoilmoitus', frequency: 'monthly' },
  },
  gb: {
    vat_monthly: { form: 'vat_return_payment', frequency: 'monthly' },
    vat_quarterly: { form: 'vat_return_payment', frequency: 'quarterly' },
    vat_quarterly_jan: { form: 'vat_return_payment', frequency: 'quarterly' },
    vat_quarterly_feb: { form: 'vat_return_payment', frequency: 'quarterly' },
    self_assessment: { form: 'income_tax_return_payment', native: 'Self Assessment', variant: 'efiling' },
    self_assessment_paper: { form: 'income_tax_return', native: 'Self Assessment', variant: 'paper' },
    self_assessment_poa: { form: 'income_tax_prepayment', native: 'Self Assessment', variant: 'second_instalment' },
    self_assessment_register: { form: 'income_tax_registration', native: 'Self Assessment' },
    mtd_itsa_update: { form: 'income_tax_update', native: 'Making Tax Digital for Income Tax', frequency: 'quarterly' },
  },
  hk: {
    individual_return: { form: 'income_tax_return', native: 'BIR60' },
  },
  ie: {
    vat3_monthly: { form: 'vat_return_payment', native: 'VAT3', frequency: 'monthly', variant: 'efiling', variantNative: 'ROS' },
    vat3_bimonthly: { form: 'vat_return_payment', native: 'VAT3', frequency: 'bimonthly', variant: 'efiling', variantNative: 'ROS' },
    vat_rtd: { form: 'vat_annual_summary', native: 'Return of Trading Details', frequency: 'annual' },
    income_tax: { form: 'income_tax_return_payment', native: 'Form 11' },
  },
  jp: {
    income_tax_individual: { form: 'income_tax_return', native: '所得税の確定申告' },
    consumption_tax_individual: { form: 'vat_return', native: '消費税の確定申告', variant: 'self_employed' },
    corporate_tax_march_fy: { form: 'corporate_and_vat_return', native: '法人税・消費税の確定申告', variant: 'march_year_end' },
  },
  kr: {
    vat_preliminary_1: { form: 'vat_return', native: '부가가치세 예정신고', variant: 'preliminary_1' },
    vat_final_1: { form: 'vat_return', native: '부가가치세 확정신고', variant: 'final_1' },
    vat_preliminary_2: { form: 'vat_return', native: '부가가치세 예정신고', variant: 'preliminary_2' },
    vat_final_2: { form: 'vat_return', native: '부가가치세 확정신고', variant: 'final_2' },
    corporate_tax_dec_fy: { form: 'corporate_tax_return', native: '법인세 신고', variant: 'december_year_end' },
    income_tax_individual: { form: 'income_tax_return', native: '종합소득세 확정신고' },
  },
  lt: {
    isaf: { form: 'invoice_register', native: 'i.SAF', frequency: 'monthly' },
    vat_return_monthly: { form: 'vat_return', native: 'FR0600', frequency: 'monthly' },
    ec_sales_list: { form: 'ec_sales_list', native: 'FR0564', frequency: 'monthly' },
  },
  lu: {
    vat_return_monthly: { form: 'vat_return', native: 'déclaration de TVA', frequency: 'monthly' },
    vat_return_quarterly: { form: 'vat_return', native: 'déclaration de TVA', frequency: 'quarterly' },
    vat_return_annual: { form: 'vat_return', native: 'déclaration annuelle de TVA', frequency: 'annual' },
    vat_return_annual_only: { form: 'vat_return', native: 'déclaration annuelle de TVA', frequency: 'annual', variant: 'annual_filers' },
    ec_sales_list: { form: 'ec_sales_list', native: 'état récapitulatif' },
  },
  lv: {
    vat_return_monthly: { form: 'vat_return', native: 'PVN deklarācija', frequency: 'monthly' },
    vat_return_quarterly: { form: 'vat_return', native: 'PVN deklarācija', frequency: 'quarterly' },
    vat_payment_monthly: { form: 'vat_payment', frequency: 'monthly' },
    vat_payment_quarterly: { form: 'vat_payment', frequency: 'quarterly' },
    ec_sales_list: { form: 'ec_sales_list', native: 'kopsavilkuma deklarācija', frequency: 'monthly' },
  },
  mt: {
    vat_return: { form: 'vat_return_payment', frequency: 'quarterly' },
    article_11_declaration: { form: 'vat_return', native: 'Article 11 declaration', frequency: 'annual' },
    ec_sales_list: { form: 'ec_sales_list', native: 'recapitulative statement', frequency: 'monthly' },
    provisional_tax: { form: 'income_tax_prepayment', native: 'provisional tax' },
  },
  nl: {
    vat_return_monthly: { form: 'vat_return', native: 'btw-aangifte', frequency: 'monthly' },
    vat_return_quarterly: { form: 'vat_return', native: 'btw-aangifte', frequency: 'quarterly' },
    ec_sales_list: { form: 'ec_sales_list', native: 'opgaaf ICP', frequency: 'monthly' },
    ec_sales_list_quarterly: { form: 'ec_sales_list', native: 'opgaaf ICP', frequency: 'quarterly' },
    income_tax_return: { form: 'income_tax_return', native: 'aangifte inkomstenbelasting' },
  },
  nz: {
    gst_monthly: { form: 'vat_return_payment', frequency: 'monthly' },
    gst_two_monthly: { form: 'vat_return_payment', frequency: 'bimonthly' },
    gst_two_monthly_even: { form: 'vat_return_payment', frequency: 'bimonthly' },
    gst_six_monthly: { form: 'vat_return_payment', frequency: 'half_yearly' },
    provisional_tax: { form: 'income_tax_prepayment', native: 'provisional tax', variant: 'standard_option' },
    terminal_tax: { form: 'income_tax_payment', native: 'terminal tax' },
    income_tax_return: { form: 'income_tax_return', native: 'IR3' },
  },
  se: {
    vat_return_monthly: { form: 'vat_return', native: 'momsdeklaration', frequency: 'monthly' },
    vat_return_quarterly: { form: 'vat_return', native: 'momsdeklaration', frequency: 'quarterly' },
    vat_return_annual: { form: 'vat_return', native: 'momsdeklaration', previousYear: true },
    vat_return_annual_eu: { form: 'vat_return', native: 'momsdeklaration', previousYear: true, variant: 'eu_trade' },
    preliminary_tax: { form: 'income_tax_prepayment', native: 'F-skatt', frequency: 'monthly' },
    ec_sales_list: { form: 'ec_sales_list', native: 'periodisk sammanställning', frequency: 'monthly' },
  },
  sg: {
    gst_f5_quarterly: { form: 'vat_return_payment', native: 'GST F5', frequency: 'quarterly' },
    form_b: { form: 'income_tax_return', native: 'Form B' },
  },
  th: {
    vat_return: { form: 'vat_return', native: 'P.P.30', frequency: 'monthly', variant: 'paper' },
    vat_return_efiling: { form: 'vat_return', native: 'P.P.30', frequency: 'monthly', variant: 'efiling' },
    income_tax_individual: { form: 'income_tax_return', native: 'P.N.D.90/91', variant: 'paper' },
    income_tax_individual_efiling: { form: 'income_tax_return', native: 'P.N.D.90/91', variant: 'efiling' },
  },
  us: {
    estimated_tax: { form: 'income_tax_prepayment', native: 'Form 1040-ES', frequency: 'quarterly' },
    income_tax_return: { form: 'income_tax_return_payment', native: 'Form 1040, Schedule C' },
    partnership_s_corp_return: { form: 'partnership_return', native: 'Form 1065, 1120-S' },
    form_941: { form: 'employer_return', native: 'Form 941', frequency: 'quarterly' },
    form_w2: { form: 'wage_statements', native: 'Form W-2' },
    form_1099_nec: { form: 'contractor_payments', native: 'Form 1099-NEC' },
  },
};

/** The structured title of a pack deadline kind, or null when the app should print the pack's own title. */
export function packDeadlineLabel(country: string | null | undefined, kind: string): PackDeadlineLabel | null {
  return LABELS[(country ?? '').trim().toLowerCase()]?.[kind] ?? null;
}
