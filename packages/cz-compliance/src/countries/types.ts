/**
 * The contract every country pack implements. A pack is plain data plus a few
 * pure functions, so a country can be added (and reviewed) without touching
 * the CZ/SK code paths. Capabilities are optional: a country can launch with
 * tax IDs, tax rates and the mandatory invoice content only, and gain a
 * registry lookup, e-invoicing or a tax calendar later. UI and backend check
 * for the capability (`pack.registry != null`), never for the country code.
 *
 * Compliance code never reads the UI locale; the locale never decides tax
 * rules (see docs/expansion/architecture.md §2.1).
 *
 * Every rule that comes from a law or an authority carries its source, and
 * every pack records the date its data was last checked, because rates and
 * e-invoicing deadlines change every year.
 */

/** ISO 3166-1 alpha-2, upper case. */
export type CountryCode = string;

/** ISO 4217, upper case. */
export type CurrencyCode = string;

export type Region = 'eu' | 'europe' | 'americas' | 'apac' | 'mena';

/** Text in the country's language(s) plus English, keyed by BCP 47 tag. */
export type LocalizedText = Readonly<Record<string, string>> & { readonly en: string };

export interface Source {
  title: string;
  url: string;
}

/** A state, province, emirate… when tax rules or registries differ by it. */
export interface Subdivision {
  /** ISO 3166-2 code, e.g. 'US-CA', 'CA-QC', 'AE-DU'. */
  code: string;
  name: string;
}

export type CountryTaxIdKind =
  /** Company / business register number (IČO, KRS, SIREN, ABN, EIN…). */
  | 'company'
  /** VAT / GST / sales-tax registration number (DIČ, USt-IdNr, TRN, GST/HST BN…). */
  | 'vat'
  /** Income-tax or other number some invoices must show (DE Steuernummer, IT codice fiscale). */
  | 'tax'
  | 'other';

/** company = business ID; register = commercial register entry; provincial_tax = a second, provincial tax number (CA QST); branch = TH head office or branch. */
export type TaxIdTerm = 'company' | 'register' | 'vat' | 'tax' | 'provincial_tax' | 'branch';

export interface TaxIdSpec {
  kind: CountryTaxIdKind;
  /** Short local name shown as the field label, e.g. 'NIP', 'ABN', 'TRN'. */
  label: LocalizedText;
  /** A valid example for placeholders and tests (a public, published example – never a real private person's ID). */
  example: string;
  /** Strips spaces, dashes, a country prefix… so `validate` and storage see one form. */
  normalize(value: string): string;
  /** Format and checksum only; no network call. */
  validate(value: string): boolean;
  /** Whether a business invoice must show it (when the supplier has one). */
  requiredOnInvoice: boolean;
  /**
   * Storage key in `tax_ids` when a pack has more than one ID of the same
   * kind, e.g. TH 'branch' next to the 'vat' tax ID. Defaults to `kind`.
   */
  key?: string;
  /**
   * What the number is, for a translated label in the app's language
   * ("Číslo v obchodním rejstříku (Handelsregisternummer)"). Defaults to
   * `kind`; set it for an 'other' ID and for numbers that are a register
   * entry rather than a business ID.
   */
  term?: TaxIdTerm;
  /**
   * How the value prints on a document, when the law words it rather than
   * printing the bare number (TH: 00000 is "สำนักงานใหญ่" / "Head office").
   * Returns the whole line, label included.
   */
  format?(value: string, lang: string): string;
  source?: Source;
}

/**
 * How the tax on an invoice is rounded, when the law fixes it. Unset: the
 * CZ/SK way (tax per rate rounded to two decimals).
 */
export interface TaxRounding {
  /** JP: one rounding per tax rate per invoice, never per line (消費税法施行令 art. 70-10). */
  scope: 'per_rate_per_invoice';
  /** The direction; JP leaves it to the business, truncation (切捨て) is the usual one. */
  mode: 'down' | 'half_up' | 'up';
  rule: string;
  source: Source;
}

export interface TaxRate {
  /** Percent, e.g. 21 or 8.1. */
  rate: number;
  kind: 'standard' | 'reduced' | 'super_reduced' | 'parking' | 'zero';
  /** Short description of what the rate covers, in English. */
  appliesTo?: string;
}

export interface TaxRateSet {
  /** ISO date the set applies from. Sets are sorted by date, the last one is current. */
  validFrom: string;
  rates: readonly TaxRate[];
  /** Set when the rates differ per subdivision (US states, CA provinces); `rates` then holds the federal / common part. */
  subdivision?: string;
}

export interface IndirectTax {
  /** 'none' for countries without a general consumption tax on invoices (e.g. some US states, or none at all). */
  kind: 'vat' | 'gst' | 'sales_tax' | 'none';
  /** Local name, e.g. 'DPH', 'MwSt.', 'TVA', 'GST/HST', 'Sales tax'. */
  name: LocalizedText;
  /**
   * The short form printed in column headings and totals, per language, where
   * it differs from `name` or from the document language's generic word
   * (CH 'MWST' instead of the German "USt.", CA 'TPS/TVH' instead of "TVA").
   */
  shortName?: Readonly<Record<string, string>>;
  rateSets: readonly TaxRateSet[];
  /** Small-business exemption (Kleinunternehmer, franchise en base, KOR…) – the threshold and the note the invoice must carry. */
  smallBusiness?: {
    threshold: number;
    currency: CurrencyCode;
    /** Mandatory invoice note for an exempt supplier. */
    invoiceNote: LocalizedText;
    source?: Source;
  };
  /** Registration threshold when it differs from the small-business one (e.g. AE AED 375,000; AU AUD 75,000). */
  registrationThreshold?: { amount: number; currency: CurrencyCode };
  /** Notes for reverse charge: domestic (construction, scrap…) and cross-border. */
  reverseChargeNote?: { domestic?: LocalizedText; crossBorder?: LocalizedText };
  source?: Source;
}

/** A piece of data a valid invoice must contain in this country. */
export type InvoiceField =
  | 'invoice_number'
  | 'issue_date'
  | 'supply_date'
  | 'due_date'
  | 'supplier_name'
  | 'supplier_address'
  | 'supplier_company_id'
  | 'supplier_vat_id'
  | 'supplier_tax_id'
  | 'customer_name'
  | 'customer_address'
  | 'customer_vat_id'
  | 'line_description'
  | 'line_quantity'
  | 'line_unit_price'
  | 'tax_rate_per_line'
  | 'tax_amount_per_rate'
  | 'total_with_tax'
  | 'tax_in_local_currency'
  | 'document_title';

export interface InvoiceRequirement {
  field: InvoiceField;
  /** When the requirement applies; missing = always. */
  when?: 'tax_registered' | 'b2b' | 'cross_border' | 'above_simplified_threshold';
  /** Legal basis, e.g. '§14 Abs. 4 UStG'. */
  rule?: string;
  /** Either field satisfies the rule (DE: Steuernummer or USt-IdNr.). */
  or?: InvoiceField;
  /** Applies only above this invoice total incl. tax, in the pack currency (AT: recipient UID above EUR 10,000). */
  minTotal?: number;
}

export interface InvoiceRules {
  /** What the document must be called, when the law prescribes it ('Tax Invoice' in AU/NZ/SG/AE, 'Faktura VAT'…). */
  title?: { standard: LocalizedText; simplified?: LocalizedText };
  requirements: readonly InvoiceRequirement[];
  /** Simplified invoices allowed below this amount (incl. tax). */
  simplifiedThreshold?: {
    amount: number;
    currency: CurrencyCode;
    /**
     * The full rules apply from exactly the amount ("AUD 1,000 or more", "CAD 100 or more").
     * Unset: simplified up to and including it ("not exceeding", EU, GB, NZ, SG).
     */
    fullRulesAtAmount?: boolean;
  };
  numbering: {
    /** A continuous, gapless sequence is required (most EU countries). */
    gapless: boolean;
    /** Several series are allowed (per branch, per year…). */
    multipleSeries: boolean;
    /** Series must be registered or communicated to the authority first (PT, ES VeriFactu…). */
    seriesRegistration?: boolean;
  };
  /**
   * Language rules, e.g. invoices must be in the local language or carry a translation.
   * `default` is the document language a company of this country starts with
   * (`countryDocumentLanguage`); a choice, not a legal rule, and the company
   * can switch per document. Missing: English.
   */
  language?: { required?: readonly string[]; default?: string; note?: string };
  /** Tax amounts must also be shown in the home currency when invoicing in another one. */
  homeCurrencyTaxRequired: boolean;
  taxRounding?: TaxRounding;
  /**
   * Lines at a reduced rate must say so (JP 軽減対象資産の譲渡等である旨):
   * they get `mark` after the description and `legend` under the table.
   */
  reducedRateMark?: { mark: string; legend: LocalizedText; rule: string; source: Source };
  /** Years the issuer must keep invoices. */
  retentionYears: number;
  source?: Source;
}

export interface EInvoiceMandate {
  scope: 'b2g' | 'b2b' | 'b2c';
  /** 'clearance' = the authority must accept the invoice before it is valid (IT SdI, PL KSeF, SA FATOORA phase 2…). */
  model: 'post_audit' | 'clearance' | 'real_time_reporting' | 'peppol_exchange';
  /** ISO date it applies from, or 'in_force'. */
  from: string;
  /** Who it applies to, e.g. 'issuers with turnover > EUR 800,000'. */
  appliesTo?: string;
  /** Format(s) accepted: 'peppol_bis', 'xrechnung', 'zugferd', 'fatturapa', 'ksef_fa3', 'facturx', 'ubl', 'cii', 'zatca_ubl', 'saf_t_pt'… */
  formats: readonly string[];
  /** The platform or network, e.g. 'SdI', 'KSeF', 'Peppol', 'NAV Online Számla', 'FATOORA'. */
  platform?: string;
  source?: Source;
}

/**
 * How a company of this country is reached on Peppol and which document it
 * sends there. Present only where Billanta can address the company; code
 * checks `pack.peppol`, never the country code.
 */
export interface PeppolProfile {
  /**
   * 'bis_billing_3' = Peppol BIS Billing 3.0 (EN 16931 UBL; Norway's EHF is
   * the same document). 'pint_ae' = the UAE's PINT AE specialisation.
   */
  document: 'bis_billing_3' | 'pint_ae';
  /** Participant identifier scheme (ICD) the company registers under, e.g. '0208'. */
  scheme: string;
  /** The identifier value from the company's IDs, or null when they are missing or invalid. */
  participantId(ids: { companyId?: string | null; vatId?: string | null }): string | null;
  /**
   * Whether Billanta generates a document this country's network accepts.
   * False keeps the profile for addressing while the send action stays
   * hidden.
   */
  sendable: boolean;
  source: Source;
}

export interface PaymentRules {
  /** IBAN is the domestic account format. */
  iban: boolean;
  /** Validates a domestic account when it is not an IBAN (US routing + account, AU BSB, CA transit…). */
  validateDomesticAccount?: (value: string) => boolean;
  /** Payment QR schemes in order of preference: 'epc', 'spayd', 'pay_by_square', 'promptpay', 'swiss_qr'… */
  qr?: readonly string[];
  /** How the payer references the invoice: CZ symbols, SEPA RF creditor reference, BE structured communication, free text. */
  reference: 'cz_symbols' | 'sepa_rf' | 'be_structured' | 'fi_reference' | 'free_text';
  /** Common local methods to mention in invoice settings: 'sepa', 'ideal', 'bizum', 'blik', 'ach', 'interac', 'payid', 'promptpay'… */
  localMethods: readonly string[];
}

export interface CompanyRegistry {
  name: string;
  url: string;
  /** Public API that Billanta could call; missing when only a web search exists. */
  api?: { url: string; auth: 'none' | 'api_key' | 'oauth' | 'certificate'; notes?: string };
}

export interface CountryTaxDeadline {
  /** ISO date. */
  date: string;
  /** Stable key, e.g. 'vat_return', 'gst_bas', 'sales_tax_ca'. */
  kind: string;
  title: LocalizedText;
  /** Who it concerns, e.g. 'monthly VAT filers'. */
  appliesTo?: string | LocalizedText;
  /** Who it concerns, for filtering by the company profile; missing = 'vat'. */
  audience?: TaxDeadlineAudience;
  /** Filing frequency the deadline belongs to, when the law offers several. */
  frequency?: 'monthly' | 'quarterly' | 'half_yearly' | 'annual';
  /**
   * Official source of the date. Only deadlines with a source and a
   * `checked` date are shown to users (dashboard, digest), so a pack opts in
   * to the tax calendar by citing its rules.
   */
  source?: Source;
  /** ISO date the rule was last checked against the source. */
  checked?: string;
  /** The period the return or payment covers, ISO dates, when there is one. */
  period?: { from: string; to: string };
  /** The authority sets the real date per taxpayer (e.g. HK returns); this is the usual one. */
  estimated?: boolean;
  /** Not shown until the company picks this kind on the dashboard (e.g. a rarely used election). */
  optIn?: boolean;
}

/**
 * vat = VAT-registered businesses; ec_sales_list = VAT-registered with
 * intra-EU B2B supplies; sole_trader = natural persons only; everyone = any
 * business, registered for VAT or not.
 */
export type TaxDeadlineAudience = 'vat' | 'ec_sales_list' | 'sole_trader' | 'everyone';

/**
 * Which official list converts a foreign-currency document to the home
 * currency for VAT, and which day of it. Set only where the law names the
 * source (PL) or where it lists several and one is the established default
 * (RO). Countries that leave the choice open (SE, DK, GB, HU's bank rate
 * default) keep the ECB fallback in the app.
 */
export interface VatExchangeRate {
  /** A `RateSourceId` from rate-sources.ts. */
  source: string;
  /** `before`: the last list published before the tax point; `on_or_before`: the list valid on it. */
  list: 'before' | 'on_or_before';
  /** Legal basis, e.g. 'art. 31a ust. 1 ustawy o VAT'. */
  rule: string;
  legalSource: Source;
  /** ISO date the rule was last checked. */
  checked: string;
}

/**
 * Period totals in the home currency that a return summary is computed from.
 * Credit notes count negative. Billanta knows only what was entered, so a
 * box it cannot fill is `null` in the result, never a guess.
 */
export interface ReturnPeriodTotals {
  sales: {
    /** Taxable supplies with tax charged (rate > 0), excluding tax. */
    standardNet: number;
    tax: number;
    /** Supplies at a 0 % rate (exports, zero-rated). */
    zeroNet: number;
    /** Lines with no rate (exempt or outside the scope). */
    exemptNet: number;
    /** Supplies with the customer in another EU country and reverse charge, split goods / services when known. */
    euNet: number;
  };
  purchases: {
    net: number;
    /** Input tax on the expenses entered. */
    tax: number;
  };
  /** Sales grouped by the tax rate entered per line (US sales tax, informational lists). */
  byRate: readonly { rate: number | null; net: number; tax: number }[];
}

export interface ReturnSummaryBox {
  /** The box, label or line number as printed on the form ('1', '1A', 'G1', 'T1', '103'). */
  code: string;
  /** The label as the authority words it. */
  label: string;
  /** Amount, or null when Billanta cannot know it and the user fills it in. */
  amount: number | null;
}

export interface ReturnSummaryForm {
  /** Short form name: 'VAT100', 'BAS', 'GST101A', 'GST34', 'VAT3', 'GST F5', 'Sales tax'. */
  form: string;
  title: LocalizedText;
  boxes(totals: ReturnPeriodTotals): ReturnSummaryBox[];
  /** Where the return is filed. */
  portal: Source;
  /** Where the box labels come from. */
  source: Source;
  checked: string;
  /** What the summary leaves to the user, in English. */
  notes?: readonly string[];
}

/** Defaults a new company of this country starts with. */
export interface CountryDefaults {
  /** First day of the usual fiscal / income-tax year as 'MM-DD' (AU '07-01', NZ '04-01', GB '04-06'). */
  fiscalYearStart: string;
  /** Usual payment terms in days. */
  paymentTermsDays: number;
  /** BCP 47 locale for dates and numbers on documents ('en-US' prints 12/5/2026). */
  documentLocale: string;
  source?: Source;
}

export type SupportLevel =
  /** Data researched and validated, nothing wired into the app yet. */
  | 'pack'
  /** Tenants of this country can issue compliant invoices. */
  | 'invoicing'
  /** Invoicing plus e-invoicing / registry / tax calendar. */
  | 'full';

export interface CountryPack {
  code: CountryCode;
  /** English name. */
  name: string;
  region: Region;
  euMember: boolean;
  currency: CurrencyCode;
  /** Decimal places used on invoices (JPY 0, HUF usually 0, most 2). */
  currencyMinorUnits: number;
  /** Cash rounding rule, when one applies (CH 0.05, some EU countries for cash). */
  cashRounding?: number;
  timeZone: string;
  /** UI locales that fit this country, first = default. */
  locales: readonly string[];
  subdivisions?: readonly Subdivision[];
  taxIds: readonly TaxIdSpec[];
  indirectTax: IndirectTax;
  invoice: InvoiceRules;
  einvoicing: readonly EInvoiceMandate[];
  peppol?: PeppolProfile;
  payments: PaymentRules;
  registry?: CompanyRegistry;
  /**
   * Regions with their own public holidays (DE Länder, CH cantons). When set,
   * `holidays` and `deadlines` take one of these codes and add its holidays;
   * the settings UI offers the choice only for packs that declare it.
   */
  holidayRegions?: readonly Subdivision[];
  /** Public holidays as ISO dates; with a `holidayRegions` code, that region's too. */
  holidays(year: number, region?: string | null): string[];
  deadlines?(year: number, region?: string | null): CountryTaxDeadline[];
  /** Official exchange-rate list for the VAT conversion of foreign-currency documents. */
  vatExchangeRate?: VatExchangeRate;
  /** Maps the period's invoices and expenses to the boxes of the local return. */
  returnSummary?: ReturnSummaryForm;
  defaults?: CountryDefaults;
  supportLevel: SupportLevel;
  /** ISO date the data was last checked against the sources. */
  verifiedAt: string;
  /** Things that still need a native accountant or lawyer, or a source that could not be confirmed. */
  caveats: readonly string[];
  sources: readonly Source[];
}
