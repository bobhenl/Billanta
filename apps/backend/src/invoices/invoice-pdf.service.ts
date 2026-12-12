import { fillTemplate } from "../tenants/email-prefs";
import { templateValues, templateVarsOf } from "../tenants/template-vars";
import { displayCustomField, documentVars } from "./custom-fields";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { Injectable, Logger } from "@nestjs/common";
import {
  amountFractionDigits,
  BILINGUAL_SEPARATOR,
  currencyMinorUnits,
  czechAccountToIban,
  epcQrPayload,
  generateQrInvoiceString,
  generateSpaydString,
  isEuCrossBorderReverseCharge,
  isEuReverseChargeService,
  isPackReducedRate,
  packReducedRateMark,
  packTaxRounding,
  isLegacyCountry,
  localized,
  packInvoiceTitle,
  paymentQrScheme,
  countryPrefsOf,
  finnishPaymentFor,
  paymentQrOn,
  paymentQrSchemeWith,
  swissQrBillOn,
  taxStatusNoteOn,
  reverseChargeWording,
  unregisteredSellerNote,
  hasNoReverseCharge,
  indirectTaxShortName,
  taxIdFields,
  taxIdLabel,
  qrInvoiceForSpayd,
  documentLanguageOf,
  documentSiteLocale,
  type DocumentLanguage,
  renderInvoicePdf,
  renderLetterPdf,
  type HomeCurrency,
  type HybridInvoiceAttachment,
  type InvoicePdfModel,
  type PdfFonts,
  PDF_FONT_FAMILIES,
  PDF_FONT_FAMILY_FILES,
  pdfFontFamilyOf,
  type PdfFontFamily,
  type SealedPdfAmounts,
  type SealedPdfQrPlan,
  type SealedQrInvoicePlan,
  creditorReferenceFrom,
  hasSwissQrBill,
  isQrIban,
  isSealed,
  isSwissQrAccount,
  qrReferenceFrom,
  splitSwissStreet,
  swissQrBillPayload,
  swissQrLanguage,
  swissQrSlipTexts,
  swissQrText,
  validateSwissQrBill,
  type SwissQrAddress,
  type SwissQrBillInput,
} from "@faktur/cz-compliance";
import { generatePayBySquareString } from "@faktur/cz-compliance/pay-by-square";
import PDFDocument from "pdfkit";
import { demoFooterText, demoWatermarkText } from "./invoice-pdf-demo";
import { EXTRA_DRAFT_NUMBER, EXTRA_PDF_LABELS, type PdfLabels } from "./invoice-pdf-labels";
import QRCode from "qrcode";
import * as schema from "../../drizzle/schema";
import { lineBase, type InvoiceVatBreakdown } from "./invoice-total.util";
import { pdfAccentOf, pdfStyleFromPrefs, pdfQrDueDateOf, pdfQrModeOf, pdfSecondLanguageOf, tintOf, type PdfQrMode } from "../tenants/invoice-form-prefs";
import { invoiceLinkOf } from "../public-links/public-link";
import { rateLineLabel } from "./exchange-rate-mode";
import { BRAND_NAME, brandCreditFor, brandCreditUrl, CREDIT_LABELS, siteUrl } from "./brand-credit";
import { tenantCountry, tenantHomeCurrencyOf, tenantTaxCountry } from "../tenants/home-currency";
import { assertServerReadable, printedTexts } from "../vault/sealed";
import { amountsSealed, assertAmountsReadable } from "../vault/sealed-amounts";
import { documentBuyerTexts } from "../vault/vault-email";
import { docDate, docNumber } from "../common/doc-format";

type InvoiceRow = typeof schema.invoices.$inferSelect;
type ContactRow = typeof schema.contacts.$inferSelect;
type TenantRow = typeof schema.tenants.$inferSelect;

/**
 * Which reverse-charge note the document prints: "eu" for a service to a
 * business in another EU state (from a payer with reverse charge ticked, or
 * from an identified person, who charges no VAT and so never ticks it),
 * "domestic" for the §92a note, else none.
 */
/**
 * A Czech or Slovak PSČ as people write it, "602 00". ARES and the other
 * registers hand it over without the space, and typed ones come both ways.
 */
export function displayPostalCode(code: string | null, country: string | null | undefined): string | null {
  const digits = code?.replace(/\s+/g, "") ?? "";
  const local = !country || ["CZ", "SK"].includes(country.toUpperCase());
  return local && /^\d{5}$/.test(digits) ? `${digits.slice(0, 3)} ${digits.slice(3)}` : code;
}

export function reverseChargeNoteKind(
  invoice: Pick<InvoiceRow, "documentType" | "reverseCharge">,
  tenant: Pick<TenantRow, "vatStatus" | "country">,
  contact?: Pick<ContactRow, "ico" | "dic" | "isPerson" | "addressCountry">,
): "eu" | "domestic" | null {
  const taxDocument = invoice.documentType === "invoice" || invoice.documentType === "credit_note";
  const country = tenantTaxCountry(tenant);
  if (!isLegacyCountry(country)) {
    // A pack country: the buyer must quote a VAT ID for the supply to shift
    // the VAT (art. 196 of Directive 2006/112/EC), and there is no § 92a.
    const eu =
      taxDocument &&
      isEuCrossBorderReverseCharge({
        sellerCountry: country,
        sellerVatRegistered: tenant.vatStatus !== "non_payer",
        buyerCountry: contact?.addressCountry,
        buyerVatId: contact?.dic,
        buyerIsPerson: contact?.isPerson,
      });
    if (eu && (invoice.reverseCharge || tenant.vatStatus === "identified")) return "eu";
    return invoice.reverseCharge ? "domestic" : null;
  }
  const customer = contact
    ? { ico: contact.ico ?? undefined, dic: contact.dic ?? undefined, isPerson: contact.isPerson, address: { countryCode: contact.addressCountry } }
    : undefined;
  const euService = taxDocument && isEuReverseChargeService(tenant.vatStatus, tenantCountry(tenant), customer);
  if (euService && (invoice.reverseCharge || tenant.vatStatus === "identified")) return "eu";
  return invoice.reverseCharge ? "domestic" : null;
}

// The layout lives in cz-compliance (invoice-pdf.ts) so the browser can draw it too.
export { BILINGUAL_SEPARATOR, mentionsReverseCharge } from "@faktur/cz-compliance";
type LineItemRow = typeof schema.invoiceLineItems.$inferSelect;
type RelatedDocument = { invoiceNumber: string | null; documentType: InvoiceRow["documentType"] } | null;
type Lang = DocumentLanguage;

// pdfkit's built-in Helvetica only covers WinAnsi, which has no č/ř/ě/ů —
// Czech text came out garbled. DejaVu (npm `dejavu-fonts-ttf`) covers all
// of CZ/SK in each family the invoice look offers (Sans, Serif, Sans Mono);
// Helvetica stays as a fallback should the package be missing.
function resolveFontFamilies(): Partial<Record<PdfFontFamily, { regular: string; bold: string }>> {
  const families: Partial<Record<PdfFontFamily, { regular: string; bold: string }>> = {};
  try {
    const dir = join(dirname(require.resolve("dejavu-fonts-ttf/package.json")), "ttf");
    for (const family of PDF_FONT_FAMILIES) {
      const regular = join(dir, PDF_FONT_FAMILY_FILES[family].regular);
      const bold = join(dir, PDF_FONT_FAMILY_FILES[family].bold);
      if (existsSync(regular) && existsSync(bold)) families[family] = { regular, bold };
    }
  } catch {
    // No package: Helvetica.
  }
  return families;
}
const FONT_FAMILIES = resolveFontFamilies();
/** DejaVu Sans on disk; the browser renderer downloads the same files (`GET /invoices/pdf-fonts/:weight`). */
export const PDF_FONT_FILES: { regular: string; bold: string } | null = FONT_FAMILIES.sans ?? null;

/** The files of a font family, falling back to Sans (then null: Helvetica) when one is missing. */
export function pdfFamilyFiles(family?: string | null): { regular: string; bold: string } | null {
  return FONT_FAMILIES[pdfFontFamilyOf(family)] ?? PDF_FONT_FILES;
}

/** apps/backend/assets/fonts, from src/ (dev, tests) or dist/src/ (the image). */
function assetFontDir(): string | null {
  for (const dir of [join(__dirname, "../../assets/fonts"), join(__dirname, "../../../assets/fonts")]) {
    if (existsSync(join(dir, "Sarabun-Regular.ttf"))) return dir;
  }
  return null;
}
const ASSET_FONTS = assetFontDir();

/**
 * Scripts DejaVu has no glyphs for: Noto Sans JP (Japanese) and Sarabun
 * (Thai, shaped by fontkit), both OFL, in assets/fonts with their
 * licences. pdfkit reads a file only when a document uses it, so the 9 MB
 * of Noto Sans JP stay on disk until a Japanese invoice is drawn.
 */
export const PDF_SCRIPT_FONT_FILES: Partial<Record<Lang, { regular: string; bold: string }>> = ASSET_FONTS
  ? {
      ja: { regular: join(ASSET_FONTS, "NotoSansJP-Regular.otf"), bold: join(ASSET_FONTS, "NotoSansJP-Bold.otf") },
      th: { regular: join(ASSET_FONTS, "Sarabun-Regular.ttf"), bold: join(ASSET_FONTS, "Sarabun-Bold.ttf") },
    }
  : {};

/**
 * One font file for the browser renderer: DejaVu in `family` (sans when
 * absent), or with `script` (ja, th) that script's font. Null for an
 * unknown weight, script or family.
 */
export function pdfFontFile(weight: string, script?: string | null, family?: string | null): { path: string; type: string } | null {
  if (weight !== "regular" && weight !== "bold") return null;
  if (script) {
    const files = Object.prototype.hasOwnProperty.call(PDF_SCRIPT_FONT_FILES, script) ? PDF_SCRIPT_FONT_FILES[script as Lang] : undefined;
    return files ? { path: files[weight], type: files[weight].endsWith(".otf") ? "font/otf" : "font/ttf" } : null;
  }
  if (family && !(PDF_FONT_FAMILIES as readonly string[]).includes(family)) return null;
  const files = pdfFamilyFiles(family);
  return files ? { path: files[weight], type: "font/ttf" } : null;
}

/** The script font a document in `lang` needs (the key for `pdfFontFile`), or null when DejaVu covers it. */
export function pdfFontScript(lang: Lang, second?: Lang | null): Lang | null {
  if (PDF_SCRIPT_FONT_FILES[lang]) return lang;
  return second && PDF_SCRIPT_FONT_FILES[second] ? second : null;
}

/**
 * The fonts of a document in `lang` (with an optional second language): the
 * script's own font where DejaVu lacks it, with DejaVu (in the chosen
 * family) as the fallback for
 * what that font lacks (Noto Sans JP has no ř or č), else DejaVu alone.
 */
export function pdfFontsFor(lang: Lang, second?: Lang | null, family?: PdfFontFamily | null): PdfFonts | null {
  const base = pdfFamilyFiles(family);
  const script = PDF_SCRIPT_FONT_FILES[lang] ?? (second ? PDF_SCRIPT_FONT_FILES[second] : undefined);
  if (!script) return base;
  return base ? { ...script, fallback: base } : script;
}

const pngDataUrl = (png: Buffer) => `data:image/png;base64,${png.toString("base64")}`;

const BASE_LABELS = {
  cs: {
    invoice: "Faktura – daňový doklad",
    invoiceNonVat: "Faktura",
    proforma: "Zálohová faktura",
    credit_note: "Opravný daňový doklad",
    quote: "Cenová nabídka",
    no: "č.",
    supplier: "Dodavatel",
    customer: "Odběratel",
    contactPerson: "Kontaktní osoba",
    ico: "IČO",
    dic: "DIČ",
    nonVatPayer: "Neplátce DPH",
    issueDate: "Datum vystavení",
    dueDate: "Datum splatnosti",
    validUntil: "Platnost do",
    taxableSupplyDate: "DUZP",
    paymentMethod: "Způsob úhrady",
    account: "Bankovní účet",
    vs: "Variabilní symbol",
    ks: "Konstantní symbol",
    ss: "Specifický symbol",
    eetPok: "POK (EET)",
    order: "Objednávka",
    issuePlace: "Místo vystavení",
    issuedBy: "Vystavil",
    related: "K dokladu",
    description: "Popis",
    quantity: "Množství",
    unitPrice: "Cena/j.",
    discount: "Sleva",
    vat: "DPH",
    total: "Celkem",
    vatRecap: "Rekapitulace DPH",
    base: "Základ",
    totalToPay: "Celkem k úhradě",
    paidSoFar: "Uhrazeno",
    remaining: "Zbývá uhradit",
    totalQuote: "Celkem",
    qr: "QR platba",
    qrPayBySquare: "PAY by square",
    qrEpc: "QR platba SEPA",
    qrInvoice: "QR Faktura",
    qrLink: "Faktura online",
    qrAfterIssue: "QR platba se doplní po vystavení",
    qrInvoiceAfterIssue: "QR Faktura se doplní po vystavení",
    reverseCharge: "Daň odvede zákazník (přenesená daňová povinnost dle § 92a zákona o DPH).",
    // Service to a business in another EU state (§29/2c ZDPH, art. 196 of Directive 2006/112/EC).
    reverseChargeEu: "Daň odvede zákazník.",
    proformaNote: "Zálohová faktura není daňovým dokladem.",
    fxRate: "Kurz ČNB",
    fxRateOn: "Kurz ČNB k {date}",
    fxRateEcbOn: "Kurz ECB k {date}",
    fxRateEcbCrossOn: "Křížový kurz ECB k {date}",
    fxRateBankOn: "Kurz {bank} k {date}",
    fxRateBankMonth: "Kurz {bank} na měsíc {month}",
    fxRateAnnual: "Jednotný kurz pro rok {year}",
    fxRateManual: "Kurz",
    vatInHome: "DPH v {currency}",
    totalInHome: "Celkem v {currency}",
    paid: "UHRAZENO",
    cancelled: "STORNO",
    methods: {
      bank_transfer: "Převodem",
      cash: "Hotově",
      card: "Kartou",
      cash_on_delivery: "Dobírkou",
      other: "Jinak",
    },
  },
  sk: {
    invoice: "Faktúra – daňový doklad",
    invoiceNonVat: "Faktúra",
    proforma: "Zálohová faktúra",
    credit_note: "Dobropis",
    quote: "Cenová ponuka",
    no: "č.",
    supplier: "Dodávateľ",
    customer: "Odberateľ",
    contactPerson: "Kontaktná osoba",
    ico: "IČO",
    dic: "DIČ",
    nonVatPayer: "Neplatiteľ DPH",
    issueDate: "Dátum vystavenia",
    dueDate: "Dátum splatnosti",
    validUntil: "Platnosť do",
    taxableSupplyDate: "Dátum dodania",
    paymentMethod: "Spôsob úhrady",
    account: "Bankový účet",
    vs: "Variabilný symbol",
    ks: "Konštantný symbol",
    ss: "Špecifický symbol",
    eetPok: "POK (EET)",
    order: "Objednávka",
    issuePlace: "Miesto vystavenia",
    issuedBy: "Vystavil",
    related: "K dokladu",
    description: "Popis",
    quantity: "Množstvo",
    unitPrice: "Cena/j.",
    discount: "Zľava",
    vat: "DPH",
    total: "Spolu",
    vatRecap: "Rekapitulácia DPH",
    base: "Základ",
    totalToPay: "Spolu na úhradu",
    paidSoFar: "Uhradené",
    remaining: "Zostáva uhradiť",
    totalQuote: "Spolu",
    qr: "QR platba",
    qrPayBySquare: "PAY by square",
    qrEpc: "QR platba SEPA",
    qrInvoice: "QR faktúra",
    qrLink: "Faktúra online",
    qrAfterIssue: "QR platba sa doplní po vystavení",
    qrInvoiceAfterIssue: "QR faktúra sa doplní po vystavení",
    reverseCharge: "Prenesenie daňovej povinnosti.",
    reverseChargeEu: "Prenesenie daňovej povinnosti.",
    fxRate: "Kurz ČNB",
    fxRateOn: "Kurz ČNB k {date}",
    fxRateEcbOn: "Kurz ECB zo dňa {date}",
    fxRateEcbCrossOn: "Krížový kurz ECB zo dňa {date}",
    fxRateBankOn: "Kurz {bank} zo dňa {date}",
    fxRateBankMonth: "Kurz {bank} na mesiac {month}",
    fxRateAnnual: "Jednotný kurz pre rok {year}",
    fxRateManual: "Kurz",
    vatInHome: "DPH v {currency}",
    totalInHome: "Spolu v {currency}",
    proformaNote: "Zálohová faktúra nie je daňovým dokladom.",
    paid: "UHRADENÉ",
    cancelled: "STORNO",
    methods: {
      bank_transfer: "Prevodom",
      cash: "V hotovosti",
      card: "Kartou",
      cash_on_delivery: "Dobierkou",
      other: "Inak",
    },
  },
  en: {
    invoice: "Tax invoice",
    invoiceNonVat: "Invoice",
    proforma: "Proforma invoice",
    credit_note: "Credit note",
    quote: "Quote",
    no: "No.",
    supplier: "Supplier",
    customer: "Customer",
    contactPerson: "Contact person",
    ico: "Reg. No.",
    dic: "VAT ID",
    nonVatPayer: "Not a VAT payer",
    issueDate: "Issue date",
    dueDate: "Due date",
    validUntil: "Valid until",
    taxableSupplyDate: "Date of supply",
    paymentMethod: "Payment method",
    account: "Bank account",
    vs: "Variable symbol",
    ks: "Constant symbol",
    ss: "Specific symbol",
    eetPok: "EET POK",
    order: "Order",
    issuePlace: "Place of issue",
    issuedBy: "Issued by",
    related: "Related to",
    description: "Description",
    quantity: "Qty",
    unitPrice: "Unit price",
    discount: "Disc.",
    vat: "VAT",
    total: "Total",
    vatRecap: "VAT summary",
    base: "Base",
    totalToPay: "Total due",
    paidSoFar: "Paid",
    remaining: "Left to pay",
    totalQuote: "Total",
    qr: "QR payment",
    qrPayBySquare: "PAY by square",
    qrEpc: "SEPA QR payment",
    qrInvoice: "QR invoice",
    qrLink: "Invoice online",
    qrAfterIssue: "QR payment is added once issued",
    qrInvoiceAfterIssue: "QR invoice is added once issued",
    reverseCharge: "Reverse charge – VAT to be accounted for by the customer.",
    reverseChargeEu: "Reverse charge – VAT to be accounted for by the customer.",
    fxRate: "ČNB rate",
    fxRateOn: "ČNB rate as of {date}",
    fxRateEcbOn: "ECB rate as of {date}",
    fxRateEcbCrossOn: "ECB cross rate as of {date}",
    fxRateBankOn: "{bank} rate as of {date}",
    fxRateBankMonth: "{bank} rate for {month}",
    fxRateAnnual: "Fixed annual rate for {year}",
    fxRateManual: "Exchange rate",
    vatInHome: "VAT in {currency}",
    totalInHome: "Total in {currency}",
    proformaNote: "A proforma invoice is not a tax document.",
    paid: "PAID",
    cancelled: "CANCELLED",
    methods: {
      bank_transfer: "Bank transfer",
      cash: "Cash",
      card: "Card",
      cash_on_delivery: "Cash on delivery",
      other: "Other",
    },
  },
} as const satisfies Record<"cs" | "sk" | "en", PdfLabels>;

// The other document languages live in invoice-pdf-labels.ts.
const L: Record<Lang, PdfLabels> = { ...BASE_LABELS, ...EXTRA_PDF_LABELS };

type Labels = PdfLabels;

/** "Datum vystavení / Issue date" for every label; identical ones ("DPH", "IBAN") stay single. */
export function bilingualLabels(primary: Labels, second: Labels): Labels {
  const join = (a: unknown, b: unknown): unknown => {
    if (typeof a === "string") return a === b ? a : `${a}${BILINGUAL_SEPARATOR}${b}`;
    if (a && typeof a === "object") {
      return Object.fromEntries(Object.entries(a).map(([k, v]) => [k, join(v, (b as Record<string, unknown>)[k])]));
    }
    return a;
  };
  return join(primary, second) as Labels;
}

/** The word for VAT in a language's labels, which a pack's own tax name replaces. */
const GENERIC_TAX_WORD: Partial<Record<Lang, RegExp>> = { en: /VAT/, fr: /TVA/, it: /IVA/, de: /USt\.|Umsatzsteuer/ };

/**
 * Labels that name the pack's own tax ("GST summary" in AU, NZ, SG, "TPS/TVH"
 * in French for CA, "MWST" in German for CH and LI), in each language the pack
 * names it in; other languages and CZ / SK keep theirs.
 */
export function packLabels(labels: Labels, country: string | null | undefined, lang: Lang): Labels {
  const word = GENERIC_TAX_WORD[lang];
  const name = word ? indirectTaxShortName(country, lang) : null;
  if (!word || !name || name === labels.vat.match(word)?.[0]) return labels;
  const swap = (v: string) => v.replace(word, name);
  return { ...labels, vat: swap(labels.vat), vatRecap: swap(labels.vatRecap), vatInHome: swap(labels.vatInHome) } as Labels;
}

/**
 * Renders the PDF of an issued document — invoice, proforma, credit note or
 * quote — in the document's language: issuer/customer blocks, dates and
 * payment details, the items table with units and discounts, the VAT
 * recapitulation, notes and (for anything payable with an account on file)
 * an embedded SPAYD "QR Platba" code.
 *
 * Uses `pdfkit`: pure JS, no headless Chromium, so the backend image stays
 * small on a VPS.
 */
/**
 * Whether the document asks the buyer for money. A quote is an offer, a
 * cancelled document is void and a credit note (negative total) pays back,
 * so none of them gets a payment QR or the "Celkem k úhradě" label.
 */
function asksForPayment(invoice: InvoiceRow, totals: InvoiceVatBreakdown): boolean {
  return invoice.documentType !== "quote" && invoice.status !== "cancelled" && totals.totalWithVat > 0;
}

function countryName(code: string, lang: Lang): string {
  try {
    return new Intl.DisplayNames([lang], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/**
 * The Finnish terms first, since that is what the payer's bank asks for, and
 * the document language after them. There is no Finnish document language,
 * so these stay out of the per-language label sets.
 */
const FI_PAYMENT_LABELS = {
  cs: { reference: "Viitenumero / Referenční číslo", barcode: "Virtuaaliviivakoodi / Virtuální čárový kód" },
  sk: { reference: "Viitenumero / Referenčné číslo", barcode: "Virtuaaliviivakoodi / Virtuálny čiarový kód" },
  en: { reference: "Viitenumero / Reference", barcode: "Virtuaaliviivakoodi / Virtual bar code" },
} as const;

/** Stands in for the number on a draft's preview. */
const DRAFT_NUMBER: Record<Lang, string> = { cs: "(koncept)", sk: "(koncept)", en: "(draft)", ...EXTRA_DRAFT_NUMBER };

@Injectable()
export class InvoicePdfService {
  private readonly logger = new Logger(InvoicePdfService.name);

  async generate(
    invoice: InvoiceRow,
    contact: ContactRow,
    tenant: TenantRow,
    lineItems: LineItemRow[],
    totals: InvoiceVatBreakdown,
    related: RelatedDocument = null,
    hybrid?: HybridInvoiceAttachment,
  ): Promise<Buffer> {
    // Důvěrný režim: the server can't read the text, and must not print ciphertext instead.
    // The browser draws those from buildModel with the vault key. An encrypted buyer
    // (category "contacts") too: buildModel leaves its name and address as envelopes.
    assertServerReadable(...printedTexts(invoice, lineItems), ...documentBuyerTexts(invoice, contact));
    // Category "amounts": the plain columns hold placeholders, so a server PDF would print zeros.
    assertAmountsReadable(invoice);
    const model = await this.buildModel(invoice, contact, tenant, lineItems, totals, related);
    const lang = documentLanguageOf(invoice.language);
    const second = pdfSecondLanguageOf(tenant.invoiceFormPrefs);
    const fonts = pdfFontsFor(lang, second && second !== lang ? second : null, model.style?.font);
    const pdf = await renderInvoicePdf(PDFDocument, model, fonts, hybrid);
    return Buffer.from(pdf.buffer, pdf.byteOffset, pdf.byteLength);
  }

  /**
   * Everything the PDF shows, already worded and formatted, so the browser
   * draws a sealed invoice with the same layout as the server. Sealed texts
   * (notes, item descriptions) stay envelopes here: nothing is derived from
   * them, the renderer opens them where the key is.
   */
  async buildModel(
    invoice: InvoiceRow,
    contact: ContactRow,
    tenant: TenantRow,
    lineItems: LineItemRow[],
    totals: InvoiceVatBreakdown,
    related: RelatedDocument = null,
  ): Promise<InvoicePdfModel> {
    const lang: Lang = documentLanguageOf(invoice.language);
    // An unissued draft is a preview: a placeholder number, no payment QR (its VS
    // comes with the number) and a stamp on every page.
    const draft = !invoice.invoiceNumber;
    if (draft) invoice = { ...invoice, invoiceNumber: DRAFT_NUMBER[lang] };
    const second = pdfSecondLanguageOf(tenant.invoiceFormPrefs);
    const t = second && second !== lang ? bilingualLabels(L[lang], L[second]) : packLabels(L[lang], tenantTaxCountry(tenant), lang);

    const payable = asksForPayment(invoice, totals);
    const sealedAmounts = amountsSealed(invoice);
    // A demo's fictional bank account must not end up in anyone's banking app.
    const qrMode = pdfQrModeOf(tenant.invoiceFormPrefs);
    const wantsQr = invoice.documentType !== "quote" && !tenant.isDemo && !draft && qrMode !== "off";
    // Sealed amounts: a link code needs no amount; a payment code waits for the browser (sealedQrPlan).
    const qr =
      wantsQr && (!sealedAmounts || qrMode === "link")
        ? await this.buildQrCode(invoice, contact, tenant, totals, payable, qrMode === "auto_link" ? "auto" : qrMode, lang)
        : null;
    // The web page as a second code: the customer opens it with a phone camera, the bank app keeps the first one.
    const linkQr =
      qrMode === "auto_link" && invoice.documentType !== "quote" && !tenant.isDemo && !draft ? await this.buildLinkQr(invoice, tenant, lang) : null;
    // A draft gets no code anyone could pay, but its preview keeps the code's place.
    const payQr = paymentQrOn(tenantTaxCountry(tenant), countryPrefsOf(tenant.countryPrefs));
    const qrPending =
      draft &&
      payable &&
      invoice.documentType !== "quote" &&
      !tenant.isDemo &&
      qrMode !== "off" &&
      invoice.paymentMethod === "bank_transfer" &&
      // A pack country gets a code only for a euro invoice (EPC), so its draft keeps no place for one otherwise.
      // CH and LI print the QR-bill slip instead, from the issued document only. With payment codes
      // switched off a CZ / SK draft still keeps the place of its QR Faktura.
      (isLegacyCountry(tenantTaxCountry(tenant))
        ? payQr || qrMode !== "payment_only"
        : payQr && invoice.currency === "EUR" && !hasSwissQrBill(tenantTaxCountry(tenant)));
    // The Swiss QR-bill replaces the payment code for CH and LI. It needs the amount, so not with sealed amounts.
    const swissQrBill = wantsQr && qrMode !== "link" && !sealedAmounts ? this.swissQrBill(invoice, contact, tenant, totals, payable) : null;

    // With the credit switched off the document carries no trace of Billanta, metadata included.
    const credit = brandCreditFor(tenant, documentSiteLocale(lang), "pdf");

    // Settings → Proměnné: `{vs}`, `{due_date}`, the company's own `{…}` in the notes.
    // Sealed amounts: the sums here are placeholders, so {amount}, {vat}… print as "–".
    const docVars = documentVars(invoice.customFields, totals, invoice.amountPaid, templateVarsOf(tenant.templateVars), (n) =>
      sealedAmounts ? "–" : `${this.formatNumber(invoice, n)} ${invoice.currency}`,
    );
    const vars = { ...templateValues(tenant, invoice, contact), ...docVars.formatted };
    // A non-VAT payer charges no VAT, so a "0%" column and a VAT summary of zeros only confuse the reader.
    const showVat = tenant.dicVatPayer || totals.byRate.some((entry) => entry.vatAmount !== 0);
    // A non-payer billing whole jobs (each line once, no unit) shows just what and how much. A tax
    // document needs the quantity and unit price (§ 29 ZDPH), so a payer and an identified
    // person's EU reverse charge invoice keep them.
    const lumpSum =
      !showVat &&
      !reverseChargeNoteKind(invoice, tenant, contact) &&
      lineItems.length > 0 &&
      lineItems.every((i) => Number(i.quantity) === 1 && !i.unit && !Number(i.discountPercent));

    // The brand name is written exactly so ("PAY by square"), never uppercased.
    const qrLabel = qr
      ? qr.kind === "pay_by_square"
        ? t.qrPayBySquare
        : qr.kind === "epc"
          ? t.qrEpc.toUpperCase()
          : (qr.kind === "spayd" ? t.qr : qr.kind === "link" ? t.qrLink : t.qrInvoice).toUpperCase()
      : "";
    // A draft made from a payment is paid already: once issued it gets the QR invoice, not a payment code.
    const paidDraft = Number(invoice.amountPaid ?? 0) >= totals.totalWithVat;
    const qrSlot = qr
      ? { label: qrLabel, png: pngDataUrl(qr.png) }
      : qrPending
        ? paidDraft || !payQr
          ?{ label: t.qrInvoice.toUpperCase(), pending: t.qrInvoiceAfterIssue }
          : { label: t.qr.toUpperCase(), pending: t.qrAfterIssue }
        : null;

    // The decimals of the amounts: the pack's when it rounds the tax to its
    // currency's unit (JP: whole yen), else the currency's ISO 4217 minor
    // units (a CZ company invoicing in JPY or HUF prints whole amounts too).
    const decimals = packTaxRounding(tenantTaxCountry(tenant), invoice.currency)?.decimals ?? currencyMinorUnits(invoice.currency);
    const homeDecimals = packTaxRounding(tenantTaxCountry(tenant), tenantHomeCurrencyOf(tenant))?.decimals ?? currencyMinorUnits(tenantHomeCurrencyOf(tenant));
    // JP: reduced-rate lines carry a mark explained in a legend (NTA Q&A 73).
    const reducedMark = packReducedRateMark(tenantTaxCountry(tenant), lang);
    const supplyDay = (invoice.taxableSupplyDate ?? invoice.issueDate ?? new Date()).toISOString().slice(0, 10);
    const reduced = (rate: number) => !!reducedMark && !invoice.reverseCharge && isPackReducedRate(tenantTaxCountry(tenant), rate, supplyDay);
    const markReduced = showVat && lineItems.some((i) => i.vatRate != null && reduced(Number(i.vatRate)));

    const accent = pdfAccentOf(tenant.invoiceFormPrefs);
    const style = pdfStyleFromPrefs(tenant.invoiceFormPrefs);
    const stamp = invoice.status === "paid" ? t.paid : invoice.status === "cancelled" ? t.cancelled : null;
    const variant = tenant.isDemo ? (tenant.classroomClassId ? "classroom" : "demo") : draft ? "draft" : null;
    const method = invoice.paymentMethodLabel || t.methods[invoice.paymentMethod];
    return {
      version: 1,
      fontScript: pdfFontScript(lang, second && second !== lang ? second : null),
      info: { title: `${invoice.invoiceNumber}`, creator: credit ? BRAND_NAME : null },
      title: this.title(t, invoice, tenant, lang, !!second && second !== lang),
      number: `${t.no} ${invoice.invoiceNumber}`,
      accent,
      tint: tintOf(accent),
      // Only a non-default look is carried, so default models stay as they were.
      ...(style ? { style } : {}),
      // A broken image must never block the invoice; the renderer skips one it cannot read.
      logo: tenant.logoData ? `data:application/octet-stream;base64,${tenant.logoData}` : null,
      stamp: stamp ? { text: stamp, color: invoice.status === "paid" ? "#059669" : "#dc2626" } : null,
      labels: {
        supplier: t.supplier,
        customer: t.customer,
        description: t.description,
        quantity: t.quantity,
        unitPrice: t.unitPrice,
        discount: t.discount,
        vat: t.vat,
        total: t.total,
        vatRecap: t.vatRecap,
        paidSoFar: t.paidSoFar,
        remaining: t.remaining,
      },
      ...this.parties(t, invoice, tenant, contact, lang, vars),
      rows: this.headerRows(t, invoice, tenant, contact, related, docVars.numbers, vars),
      noteAbove: invoice.noteAbove,
      vars,
      table: this.table(lineItems, invoice, showVat, lumpSum, decimals, markReduced ? (rate) => (reduced(rate) ? reducedMark!.mark : "") : null),
      totals: this.totals(t, totals, invoice, tenantHomeCurrencyOf(tenant), showVat, decimals, homeDecimals),
      payment: {
        rows: [...this.bankRows(t, invoice, tenant, contact), ...this.finnishRows(invoice, tenant, contact, totals, lang, draft)],
        qr: qrSlot,
        linkQr: linkQr ? { label: t.qrLink.toUpperCase(), png: pngDataUrl(linkQr) } : null,
      },
      notes: {
        reverseCharge: this.reverseChargeNote(t, invoice, tenant, contact, lang),
        proforma: invoice.documentType === "proforma" ? t.proformaNote : null,
        paymentInstructions:
          invoice.documentType !== "quote" && invoice.paymentInstructions ? `${method}: ${fillTemplate(invoice.paymentInstructions, vars)}` : null,
        noteBelow: invoice.noteBelow,
        issuedBy: invoice.issuedByName ? `${t.issuedBy}: ${invoice.issuedByName}` : null,
        reducedRate: markReduced ? reducedMark!.legend : null,
      },
      credit: credit ? { text: `${credit.label} · ${siteUrl().replace(/^https?:\/\//, "")}`, url: credit.url } : null,
      watermark: variant ? { stamp: demoWatermarkText(lang, variant), footer: demoFooterText(lang, variant) } : null,
      swissQrBill,
      ...(sealedAmounts
        ? {
            sealedAmounts: {
              currency: invoice.currency,
              reverseCharge: invoice.reverseCharge,
              items: lineItems.map((i) => i.encAmounts ?? ""),
              units: lineItems.map((i) => i.unit ?? null),
              vatPayer: tenant.dicVatPayer,
              mayAskForPayment: invoice.documentType !== "quote" && invoice.status !== "cancelled",
              quote: invoice.documentType === "quote",
              paid: invoice.status === "paid",
              labels: { base: t.base, vat: t.vat, total: t.total, totalToPay: t.totalToPay, totalQuote: t.totalQuote },
              fx: this.sealedFx(t, invoice, tenantHomeCurrencyOf(tenant)),
              qr: wantsQr && qrMode !== "link" && invoice.status !== "paid" ? this.sealedQrPlan(t, invoice, contact, tenant) : null,
              // Drawn only when no payment code is (a paid document, or no bank transfer), as for plain amounts.
              invoiceQr:
                wantsQr && qrMode !== "link" && qrMode !== "payment_only" && invoice.invoiceNumber && isLegacyCountry(tenantTaxCountry(tenant))
                  ? { kind: "invoice", label: t.qrInvoice.toUpperCase(), params: this.sealedQrInvoicePlan(invoice, contact, tenant, invoice.dueDate) }
                  : null,
              // Filled in by the caller that reads invoice_sealed_payments (InvoicesService.pdfModel).
              payments: [],
            },
          }
        : {}),
    };
  }

  /**
   * QR Faktura of a sealed document without its sums: everything
   * `buildQrCode` puts into the SID except the total and VAT lines, which
   * the browser adds after unlock (sealedQrInvoiceString).
   */
  private sealedQrInvoicePlan(invoice: InvoiceRow, contact: ContactRow, tenant: TenantRow, dueDate: Date | null | undefined): SealedQrInvoicePlan {
    const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : undefined);
    return {
      invoiceNumber: invoice.invoiceNumber ?? "",
      issueDate: day(invoice.issueDate ?? new Date())!,
      currency: invoice.currency,
      dueDate: day(dueDate),
      taxableSupplyDate: day(invoice.taxableSupplyDate),
      variableSymbol: invoice.variableSymbol ?? undefined,
      orderNumber: invoice.orderNumber ?? undefined,
      supplierIco: tenant.ico ?? undefined,
      supplierDic: tenant.dic ?? undefined,
      customerIco: contact.ico ?? undefined,
      customerDic: contact.dic ?? undefined,
      vatPayer: tenant.dicVatPayer,
      documentType: invoice.documentType === "proforma" ? 0 : invoice.documentType === "credit_note" ? 1 : undefined,
      advance: invoice.documentType === "proforma",
      reverseCharge: invoice.reverseCharge,
      iban: this.iban(tenant) ?? undefined,
      exchangeRate: invoice.exchangeRate ? Number(invoice.exchangeRate) : undefined,
      software: brandCreditFor(tenant, "cs", "pdf") ? BRAND_NAME : undefined,
    };
  }

  /**
   * The payment code of a document with sealed amounts, without the amount:
   * the browser adds it after unlock and draws the code. The SPAYD carries
   * the QR Faktura plan, filled with the totals in the browser too.
   */
  private sealedQrPlan(t: Labels, invoice: InvoiceRow, contact: ContactRow, tenant: TenantRow): SealedPdfQrPlan | null {
    // The browser draws only SPAYD and PAY by square; a pack country's sealed document goes without a code.
    if (!isLegacyCountry(tenantTaxCountry(tenant))) return null;
    if (!paymentQrOn(tenantTaxCountry(tenant), countryPrefsOf(tenant.countryPrefs))) return null;
    const iban = this.iban(tenant);
    if (!iban || invoice.paymentMethod !== "bank_transfer" || invoice.status === "cancelled") return null;
    const dueDate = pdfQrDueDateOf(tenant.invoiceFormPrefs) && invoice.dueDate ? invoice.dueDate.toISOString().slice(0, 10) : undefined;
    const common = {
      iban,
      currency: invoice.currency,
      variableSymbol: invoice.variableSymbol ?? undefined,
      dueDate,
      message: invoice.invoiceNumber ?? undefined,
    };
    if (paymentQrScheme({ payeeIban: iban, currency: invoice.currency, buyerCountry: contact.addressCountry }) === "pay_by_square") {
      return {
        kind: "pay_by_square",
        label: t.qrPayBySquare,
        params: {
          ...common,
          bic: tenant.bankAccountSwift ?? undefined,
          invoiceId: invoice.invoiceNumber ?? undefined,
          beneficiaryName: tenant.legalName,
          beneficiaryStreet: tenant.addressStreet ?? undefined,
          beneficiaryCity: tenant.addressCity ?? undefined,
        },
      };
    }
    // Same dates as buildQrCode: the embedded SID follows the due-date setting.
    const invoiceParams = invoice.invoiceNumber ? this.sealedQrInvoicePlan(invoice, contact, tenant, dueDate ? invoice.dueDate : null) : undefined;
    return { kind: "spayd", label: t.qr.toUpperCase(), params: { ...common, invoice: invoiceParams } };
  }

  /** The home-currency lines of a sealed foreign-currency document, without their amounts. */
  private sealedFx(t: Labels, invoice: InvoiceRow, home: HomeCurrency): SealedPdfAmounts["fx"] {
    const rate = invoice.exchangeRate ? Number(invoice.exchangeRate) : null;
    const rateLabel = rateLineLabel(t, invoice, invoice.taxableSupplyDate ?? invoice.issueDate ?? null);
    if (invoice.currency === home || !rate || !rateLabel) return null;
    const perEuro = home === "EUR";
    const rateText = docNumber(invoice, perEuro ? 1 / rate : rate, { maximumFractionDigits: 4 });
    return {
      rateLine: `${rateLabel} ${rateText} ${perEuro ? `${invoice.currency}/${home}` : `${home}/${invoice.currency}`}`,
      rate,
      home,
      vatInHome: t.vatInHome.replaceAll("{currency}", home),
      totalInHome: t.totalInHome.replaceAll("{currency}", home),
    };
  }

  /**
   * A plain A4 letter: a bold title and paragraphs separated by blank lines,
   * with the same font and footer credit as the invoices. The public payment
   * reminder generator uses it; the text is the visitor's, nothing is stored.
   */
  async generateLetter(input: { language: "cs" | "sk" | "en"; title: string; body: string }): Promise<Buffer> {
    // No company behind a public letter, so no referral code and no opt-out.
    const credit = {
      text: `${CREDIT_LABELS[input.language]} · ${siteUrl().replace(/^https?:\/\//, "")}`,
      url: brandCreditUrl(input.language, "pdf", null),
    };
    const pdf = await renderLetterPdf(PDFDocument, { title: input.title, body: input.body, creator: BRAND_NAME, credit }, PDF_FONT_FILES);
    return Buffer.from(pdf.buffer, pdf.byteOffset, pdf.byteLength);
  }

  /**
   * "QR Platba + Faktura": the SPAYD payment code with the invoice itself
   * embedded as QR Faktura (X-INV), so the customer's bank app pays it and
   * their accounting app imports it from the same scan. Without a payable
   * bank transfer the PDF still gets a standalone QR Faktura.
   *
   * Slovak payers get PAY by square instead (rule in paymentQrScheme). It
   * has no slot for QR Faktura, so that code only pays.
   *
   * Settings → Faktury can swap this for a link to the invoice's web page
   * (every way to pay is there) or keep only the payment code (PDF_QR_MODES).
   */
  private async buildQrCode(
    invoice: InvoiceRow,
    contact: ContactRow,
    tenant: TenantRow,
    totals: InvoiceVatBreakdown,
    payable: boolean,
    mode: PdfQrMode,
    lang: Lang,
  ): Promise<{ png: Buffer; kind: "spayd" | "pay_by_square" | "epc" | "invoice" | "link" } | null> {
    if (mode === "link") {
      const png = await this.buildLinkQr(invoice, tenant, lang);
      return png ? { png, kind: "link" } : null;
    }
    if (!isLegacyCountry(tenantTaxCountry(tenant))) return this.buildEpcQr(invoice, contact, tenant, totals, payable);
    // Same gate as the client-portal page (apps/frontend/app/[locale]/i/[token]/page.tsx):
    // prefer the stored IBAN, otherwise derive it from the domestic
    // account number + bank code, and omit the payment part when neither is on file.
    const iban = this.iban(tenant);
    // Without the date the customer's bank offers to pay today instead of on the due date. Banks
    // also read it from the QR Faktura inside the payment code, so that copy drops it too; a
    // QR Faktura on its own is for bookkeeping and keeps it.
    const dueDate = pdfQrDueDateOf(tenant.invoiceFormPrefs) ? (invoice.dueDate ?? undefined) : undefined;
    const sidWith = (sidDueDate: Date | undefined) =>
      invoice.invoiceNumber
      ? generateQrInvoiceString({
          invoiceNumber: invoice.invoiceNumber,
          issueDate: invoice.issueDate ?? new Date(),
          totalAmount: totals.totalWithVat,
          currency: invoice.currency,
          dueDate: sidDueDate,
          taxableSupplyDate: invoice.taxableSupplyDate ?? undefined,
          variableSymbol: invoice.variableSymbol ?? undefined,
          orderNumber: invoice.orderNumber ?? undefined,
          supplierIco: tenant.ico ?? undefined,
          supplierDic: tenant.dic ?? undefined,
          customerIco: contact.ico ?? undefined,
          customerDic: contact.dic ?? undefined,
          vatLines: tenant.dicVatPayer
            ? totals.byRate.map((r) => ({ rate: r.vatRatePercent, base: r.totalWithoutVat, vat: r.vatAmount }))
            : [],
          documentType: invoice.documentType === "proforma" ? 0 : invoice.documentType === "credit_note" ? 1 : undefined,
          advance: invoice.documentType === "proforma",
          reverseCharge: invoice.reverseCharge,
          iban: iban ?? undefined,
          exchangeRate: invoice.exchangeRate ? Number(invoice.exchangeRate) : undefined,
          software: brandCreditFor(tenant, "cs", "pdf") ? BRAND_NAME : undefined,
        })
      : null;
    const sid = sidWith(invoice.dueDate ?? undefined);

    // After a partial payment the QR asks only for what is left; a paid document
    // gets no payment code at all (it used to ask for the full amount again).
    const amount =
      invoice.status === "paid" ? 0 : Math.max(0, Math.round((totals.totalWithVat - Number(invoice.amountPaid ?? 0)) * 100) / 100);
    // Payment codes switched off (Settings → Country and documents): the QR Faktura below still follows pdfQr.
    const payQr = paymentQrOn(tenantTaxCountry(tenant), countryPrefsOf(tenant.countryPrefs));
    if (payQr && payable && amount > 0 && iban && invoice.paymentMethod === "bank_transfer") {
      const scheme = paymentQrScheme({ payeeIban: iban, currency: invoice.currency, buyerCountry: contact.addressCountry });
      const bysquare = scheme === "pay_by_square" ? this.payBySquare(invoice, tenant, iban, amount, dueDate) : null;
      if (bysquare) {
        return { png: await QRCode.toBuffer(bysquare, { type: "png", margin: 1, width: 280, errorCorrectionLevel: "M" }), kind: "pay_by_square" };
      }
      const spayd = generateSpaydString({
        iban,
        amount,
        currency: invoice.currency,
        variableSymbol: invoice.variableSymbol ?? undefined,
        dueDate,
        message: invoice.invoiceNumber ?? undefined,
        invoice: sid ? qrInvoiceForSpayd(sidWith(dueDate)!) : undefined,
      });
      return { png: await QRCode.toBuffer(spayd, { type: "png", margin: 1, width: 280, errorCorrectionLevel: "M" }), kind: "spayd" };
    }
    if (!sid || mode === "payment_only") return null;
    return { png: await QRCode.toBuffer(sid, { type: "png", margin: 1, width: 280, errorCorrectionLevel: "M" }), kind: "invoice" };
  }

  /**
   * The payment code alone (SPAYD or PAY by square), for the invoice and
   * reminder e-mails. It carries account, amount, VS and dates, never the
   * document's texts, so it works for an encrypted document too. Null when
   * nothing is to be paid by transfer.
   */
  async paymentQr(invoice: InvoiceRow, contact: ContactRow, tenant: TenantRow, totals: InvoiceVatBreakdown): Promise<Buffer | null> {
    // Sealed amounts: the server knows no amount to put in the code.
    if (amountsSealed(invoice)) return null;
    if (!invoice.invoiceNumber || tenant.isDemo || pdfQrModeOf(tenant.invoiceFormPrefs) === "off") return null;
    const lang: Lang = documentLanguageOf(invoice.language);
    const qr = await this.buildQrCode(invoice, contact, tenant, totals, asksForPayment(invoice, totals), "payment_only", lang);
    return qr && (qr.kind === "spayd" || qr.kind === "pay_by_square" || qr.kind === "epc") ? qr.png : null;
  }

  /**
   * A pack country's payment code: the EPC (SEPA) QR when the pack lists it,
   * the invoice is in euro and the account is an IBAN. Otherwise none: SPAYD
   * and QR Faktura are Czech formats its banks do not read.
   */
  private async buildEpcQr(
    invoice: InvoiceRow,
    contact: ContactRow,
    tenant: TenantRow,
    totals: InvoiceVatBreakdown,
    payable: boolean,
  ): Promise<{ png: Buffer; kind: "epc" } | null> {
    const iban = tenant.bankAccountIban?.replace(/\s+/g, "") || null;
    const amount =
      invoice.status === "paid" ? 0 : Math.max(0, Math.round((totals.totalWithVat - Number(invoice.amountPaid ?? 0)) * 100) / 100);
    if (!payable || !(amount > 0) || !iban || invoice.paymentMethod !== "bank_transfer") return null;
    const scheme = paymentQrSchemeWith(tenantTaxCountry(tenant), countryPrefsOf(tenant.countryPrefs), {
      payeeIban: iban,
      currency: invoice.currency,
      buyerCountry: contact.addressCountry,
    });
    if (scheme !== "epc") return null;
    const payload = epcQrPayload({
      name: tenant.legalName,
      iban,
      bic: tenant.bankAccountSwift ?? undefined,
      amount,
      // A Finnish invoice's reference in the structured field, so the bank pays against it.
      reference: finnishPaymentFor(tenantTaxCountry(tenant), countryPrefsOf(tenant.countryPrefs), {
        invoiceNumber: invoice.invoiceNumber,
        currency: invoice.currency,
        buyerCountry: contact.addressCountry,
        amountDue: 0,
      })?.creditorReference,
      text: invoice.invoiceNumber ?? undefined,
    });
    // EPC069-12 asks for error correction level M.
    return payload ? { png: await QRCode.toBuffer(payload, { type: "png", margin: 1, width: 280, errorCorrectionLevel: "M" }), kind: "epc" } : null;
  }

  /**
   * The Swiss QR-bill of a CH / LI company: payment part and receipt for
   * what is left to pay by transfer. A QR-IBAN gets a QR reference from the
   * variable symbol or the invoice number; a normal IBAN an RF creditor
   * reference from the invoice number. Null when anything the guidelines
   * require is missing (address, a CH/LI account, CHF or EUR), rather than
   * a slip a bank would reject.
   */
  private swissQrBill(invoice: InvoiceRow, contact: ContactRow, tenant: TenantRow, totals: InvoiceVatBreakdown, payable: boolean) {
    if (!swissQrBillOn(tenantTaxCountry(tenant), countryPrefsOf(tenant.countryPrefs))) return null;
    const amount =
      invoice.status === "paid" ? 0 : Math.max(0, Math.round((totals.totalWithVat - Number(invoice.amountPaid ?? 0)) * 100) / 100);
    if (!payable || !(amount > 0) || invoice.paymentMethod !== "bank_transfer") return null;
    const currency = invoice.currency.toUpperCase() as SwissQrBillInput["currency"];
    if (currency !== "CHF" && currency !== "EUR") return null;
    const account = tenant.bankAccountIban?.replace(/\s+/g, "").toUpperCase() ?? "";
    if (!isSwissQrAccount(account)) return null;

    const text = (value: string | null | undefined, max: number) => swissQrText(value).slice(0, max).trim();
    const address = (name: string | null | undefined, street: string | null | undefined, postal: string | null | undefined, town: string | null | undefined, country: string | null | undefined): SwissQrAddress | null => {
      const parts = splitSwissStreet(swissQrText(street));
      const out = {
        name: text(name, 70),
        street: text(parts.street, 70),
        buildingNumber: text(parts.buildingNumber, 16),
        postalCode: text(postal, 16),
        town: text(town, 35),
        country: (country ?? "").trim().toUpperCase(),
      };
      return out.name && out.postalCode && out.town && /^[A-Z]{2}$/.test(out.country) ? out : null;
    };
    const creditor = address(tenant.legalName, tenant.addressStreet, tenant.addressPostalCode, tenant.addressCity, tenant.addressCountry);
    if (!creditor) return null;
    // An encrypted buyer stays off the slip: the payer fills in the blank box.
    const buyerSealed = [contact.legalName, contact.addressStreet, contact.addressPostalCode, contact.addressCity].some((v) => !!v && isSealed(v));
    const debtor = buyerSealed
      ? null
      : address(contact.legalName, contact.addressStreet, contact.addressPostalCode, contact.addressCity, contact.addressCountry);

    let reference: string | null;
    if (isQrIban(account)) {
      // v2.4: a QR-IBAN with its QR reference is for CHF only.
      if (currency !== "CHF") return null;
      reference = qrReferenceFrom(invoice.variableSymbol || invoice.invoiceNumber || "");
      if (!reference) return null;
    } else {
      reference = creditorReferenceFrom(invoice.invoiceNumber ?? "");
    }
    const input: SwissQrBillInput = {
      account,
      creditor,
      amount,
      currency,
      debtor,
      reference,
      message: text(invoice.invoiceNumber, 140) || null,
    };
    const payload = swissQrBillPayload(input);
    if (!payload) {
      const codes = validateSwissQrBill(input).map((e) => `${e.code}:${e.field}`);
      this.logger.warn(`Swiss QR-bill skipped for invoice ${invoice.id}: ${codes.join(", ")}`);
      return null;
    }
    // Chapter 6.1: error correction level M.
    const matrix = QRCode.create(payload, { errorCorrectionLevel: "M" }).modules;
    const slip = swissQrSlipTexts(input, swissQrLanguage(invoice.language));
    return {
      ...slip,
      amount: slip.amount!,
      qr: { size: matrix.size, modules: Array.from(matrix.data, (d) => (d ? "1" : "0")).join("") },
    };
  }

  /** A code that opens the invoice's web page; a draft has no working page yet. */
  private async buildLinkQr(invoice: InvoiceRow, tenant: TenantRow, lang: Lang): Promise<Buffer | null> {
    if (!invoice.invoiceNumber || !invoice.publicToken) return null;
    // The web page is routed in cs, sk and en only.
    const url = `${siteUrl()}/${documentSiteLocale(lang)}/i/${invoiceLinkOf(tenant, invoice)}`;
    return QRCode.toBuffer(url, { type: "png", margin: 1, width: 280, errorCorrectionLevel: "M" });
  }

  /**
   * PAY by square validates the IBAN and BIC, SPAYD does not. A bad account
   * on file must not break the whole PDF, so the caller falls back to SPAYD.
   */
  private payBySquare(invoice: InvoiceRow, tenant: TenantRow, iban: string, amount: number, dueDate: Date | undefined): string | null {
    try {
      return generatePayBySquareString({
        iban,
        bic: tenant.bankAccountSwift ?? undefined,
        amount,
        currency: invoice.currency,
        variableSymbol: invoice.variableSymbol ?? undefined,
        dueDate,
        message: invoice.invoiceNumber ?? undefined,
        invoiceId: invoice.invoiceNumber ?? undefined,
        beneficiaryName: tenant.legalName,
        beneficiaryStreet: tenant.addressStreet ?? undefined,
        beneficiaryCity: tenant.addressCity ?? undefined,
      });
    } catch (error) {
      this.logger.warn(`PAY by square failed for invoice ${invoice.id}, using SPAYD: ${(error as Error).message}`);
      return null;
    }
  }

  private iban(tenant: TenantRow): string | null {
    return (
      tenant.bankAccountIban ??
      (tenant.bankAccountNumber ? czechAccountToIban(tenant.bankAccountNumber, tenant.bankAccountBankCode) : null)
    );
  }

  private title(t: Labels, invoice: InvoiceRow, tenant: TenantRow, lang: Lang, bilingual: boolean): string {
    if (invoice.documentType === "invoice") {
      // A pack country's own heading ('Tax invoice' in AU and SG, plain 'Invoice' under US sales tax).
      // Not with a second language: the bilingual label already pairs both.
      const packTitle = !bilingual ? packInvoiceTitle(tenantTaxCountry(tenant), lang, !!tenant.dicVatPayer) : null;
      return packTitle ?? (tenant.dicVatPayer ? t.invoice : t.invoiceNonVat);
    }
    return t[invoice.documentType];
  }

  private parties(
    t: Labels,
    invoice: InvoiceRow,
    tenant: TenantRow,
    contact: ContactRow,
    lang: Lang,
    vars: Record<string, string>,
  ): Pick<InvoicePdfModel, "supplier" | "customer"> {
    const address = (street: string | null, city: string | null, postalCode: string | null) => [
      ...(street ? [{ text: street }] : []),
      ...(city || postalCode ? [{ text: `${postalCode ?? ""} ${city ?? ""}`.trim() }] : []),
    ];
    // Once the buyer's country is printed, the seller's is too, so a foreign reader sees both sides.
    const buyerCountry = contact.addressCountry?.toUpperCase();
    const sellerCountry = tenantTaxCountry(tenant);
    const foreignBuyer = !!buyerCountry && buyerCountry !== sellerCountry;
    // A Czech DIČ reads as "VAT payer" to most accountants, so a non-payer prints it only for a buyer
    // abroad, where an EU reverse charge needs it. A Slovak DIČ is the
    // income tax number, distinct from the IČ DPH, so it stays.
    const ownDic = tenant.dicVatPayer || sellerCountry !== "CZ" || foreignBuyer;
    // A pack country names its IDs its own way (Handelsregister, USt-IdNr., NIP…); CZ/SK keep IČO / DIČ.
    const pack = !isLegacyCountry(sellerCountry);
    const ownLabel = (column: "ico" | "dic") => (pack ? taxIdLabel(sellerCountry, column, lang) : null) ?? t[column];
    // The buyer's IDs are named by the buyer's country whoever sells: a Czech seller's German buyer
    // has a USt-IdNr., not an IČO / DIČ.
    const buyerLabel = (column: "ico" | "dic") =>
      (buyerCountry && !isLegacyCountry(buyerCountry) ? taxIdLabel(buyerCountry, column, lang) : null) ?? t[column];
    // The other IDs the pack asks for on the invoice (DE Steuernummer when there is no USt-IdNr.…).
    const extraIds = pack
      ? taxIdFields(sellerCountry)
          .filter((f) => f.column === "tax_ids" && tenant.taxIds?.[f.key])
          .map((f) => ({ text: f.format ? f.format(tenant.taxIds[f.key]!, lang) : `${localized(f.label, lang)}: ${tenant.taxIds[f.key]}` }))
      : [];
    // A buyer in the seller's country prints the same pack IDs it has on file (TH: head office / branch,
    // DG Notification No. 199).
    const buyerExtraIds =
      pack && (!buyerCountry || buyerCountry === sellerCountry)
        ? taxIdFields(sellerCountry)
            .filter((f) => f.column === "tax_ids" && f.requiredOnInvoice && contact.taxIds?.[f.key])
            .map((f) => ({ text: f.format ? f.format(contact.taxIds[f.key]!, lang) : `${localized(f.label, lang)}: ${contact.taxIds[f.key]}` }))
        : [];
    // "Not a VAT payer" is a Czech idea; a pack says it its own way, or not at all where there is
    // no registration to speak of (US sales tax, HK).
    // A company may leave the plain statement out (Settings → Country and documents); a note the law asks for stays.
    const packNote = pack ? unregisteredSellerNote(sellerCountry, lang) : null;
    const nonPayerNote =
      packNote === false || !taxStatusNoteOn(sellerCountry, countryPrefsOf(tenant.countryPrefs)) ? null : (packNote ?? t.nonVatPayer);
    const supplier = [
      ...address(tenant.addressStreet, tenant.addressCity, displayPostalCode(tenant.addressPostalCode, sellerCountry)),
      ...(foreignBuyer ? [{ text: countryName(sellerCountry, lang) }] : []),
      ...(tenant.ico ? [{ text: `${ownLabel("ico")}: ${tenant.ico}` }] : []),
      ...(tenant.dic && ownDic ? [{ text: `${ownLabel("dic")}: ${tenant.dic}` }] : []),
      ...extraIds,
      ...(!tenant.dicVatPayer && nonPayerNote ? [{ text: nonPayerNote, ...(pack ? { width: 240 } : {}) }] : []),
      // The trade or commercial register entry describes the seller, so it sits with the seller.
      ...(tenant.registryNote ? [{ text: fillTemplate(tenant.registryNote, vars), width: 240 }] : []),
      ...(tenant.email ? [{ text: tenant.email }] : []),
      ...(tenant.phone ? [{ text: tenant.phone }] : []),
    ];
    const customer = [
      ...address(contact.addressStreet, contact.addressCity, displayPostalCode(contact.addressPostalCode, contact.addressCountry)),
      // A buyer abroad gets the country, in the document language.
      ...(foreignBuyer && buyerCountry ? [{ text: countryName(buyerCountry, lang) }] : []),
      ...(contact.ico ? [{ text: `${buyerLabel("ico")}: ${contact.ico}` }] : []),
      ...(contact.dic ? [{ text: `${buyerLabel("dic")}: ${contact.dic}` }] : []),
      ...buyerExtraIds,
      ...(invoice.buyerContactPerson ? [{ text: `${t.contactPerson}: ${invoice.buyerContactPerson}`, width: 240 }] : []),
    ];
    return { supplier: { name: tenant.legalName, lines: supplier }, customer: { name: contact.legalName, lines: customer } };
  }

  /** Dates (left) and payment details (right) under the parties. */
  private headerRows(
    t: Labels,
    invoice: InvoiceRow,
    tenant: TenantRow,
    contact: ContactRow,
    related: RelatedDocument,
    numbers: Record<string, number>,
    vars: Record<string, string>,
  ): InvoicePdfModel["rows"] {
    const fmt = (d: Date | null) => (d ? docDate(invoice, d) : "–");
    const left: Array<[string, string]> = [[t.issueDate, fmt(invoice.issueDate)]];
    // DUZP belongs on tax documents only (§29 ZDPH); a non-payer's invoice is
    // not one, and printing the date there only raises questions.
    const taxDocument = invoice.documentType === "invoice" || invoice.documentType === "credit_note";
    // An identified person's domestic invoice is not a tax document either; only the EU reverse
    // charge one is.
    if (taxDocument && (tenant.dicVatPayer || (tenant.vatStatus === "identified" && !!reverseChargeNoteKind(invoice, tenant, contact)))) {
      left.push([t.taxableSupplyDate, fmt(invoice.taxableSupplyDate ?? invoice.issueDate)]);
    }
    if (invoice.dueDate) left.push([invoice.documentType === "quote" ? t.validUntil : t.dueDate, fmt(invoice.dueDate)]);
    if (invoice.orderNumber) left.push([t.order, invoice.orderNumber]);
    if (invoice.issuePlace) left.push([t.issuePlace, invoice.issuePlace]);
    for (const field of invoice.customFields ?? []) {
      if (field.internal) continue; // team-only note
      left.push([field.label, displayCustomField(field, numbers, (n) => this.formatAmount(invoice, n, invoice.currency), (s) => fillTemplate(s, vars))]);
    }
    if (related?.invoiceNumber) left.push([t.related, related.invoiceNumber]);

    const right: Array<[string, string]> = [];
    if (invoice.documentType !== "quote") {
      right.push([t.paymentMethod, invoice.paymentMethodLabel || t.methods[invoice.paymentMethod]]);
      if (invoice.variableSymbol) right.push([t.vs, invoice.variableSymbol]);
      if (invoice.constantSymbol) right.push([t.ks, invoice.constantSymbol]);
      if (invoice.specificSymbol) right.push([t.ss, invoice.specificSymbol]);
      // The POK the Financial Administration confirmed the cash or card sale with (src/eet/).
      if (invoice.eetPok) right.push([t.eetPok, invoice.eetPok]);
    }
    return { left, right };
  }

  private table(
    lineItems: LineItemRow[],
    invoice: InvoiceRow,
    showVat: boolean,
    lumpSum: boolean,
    decimals = 2,
    mark: ((rate: number) => string) | null = null,
  ): InvoicePdfModel["table"] {
    const currency = invoice.currency;
    return {
      showVat,
      lumpSum,
      hasDiscount: lineItems.some((i) => Number(i.discountPercent) !== 0),
      items: lineItems.map((item) => ({
        description: item.description,
        code: item.code ?? null,
        quantity: `${this.formatNumber(invoice, Number(item.quantity))}${item.unit ? ` ${item.unit}` : ""}`,
        unitPrice: this.formatAmount(invoice, Number(item.unitPrice), currency, Math.max(decimals, this.fractionDigits(Number(item.unitPrice)))),
        discount: Number(item.discountPercent) ? `${this.formatNumber(invoice, Number(item.discountPercent))}%` : "",
        vatRate: `${invoice.reverseCharge ? 0 : item.vatRate != null ? Number(item.vatRate) : 0}%${mark && item.vatRate != null ? mark(Number(item.vatRate)) : ""}`,
        total: this.formatAmount(invoice, lineBase(item), currency, decimals),
      })),
    };
  }

  private totals(
    t: Labels,
    totals: InvoiceVatBreakdown,
    invoice: InvoiceRow,
    home: HomeCurrency,
    showVat: boolean,
    decimals = 2,
    homeDecimals = 2,
  ): InvoicePdfModel["totals"] {
    const currency = invoice.currency;
    // Paid or partly paid: "Celkem", then what was paid and what is left (0 once
    // settled), so a paid invoice no longer reads "Celkem k úhradě" with the full sum.
    const paid = invoice.documentType === "quote" ? 0 : invoice.status === "paid" ? totals.totalWithVat : Number(invoice.amountPaid ?? 0);
    const label = invoice.documentType === "quote" ? t.totalQuote : paid > 0 || !asksForPayment(invoice, totals) ? t.total : t.totalToPay;
    // §29 ZDPH / § 74 ods. 1 písm. i SK: a foreign-currency tax document
    // states the VAT in the home currency too (CZK, or EUR for SK).
    // The label follows the mode stored at issue; "none" (non-payers only,
    // see exchange-rate-mode.ts) prints no conversion.
    const rate = invoice.exchangeRate ? Number(invoice.exchangeRate) : null;
    const rateLabel = rateLineLabel(t, invoice, invoice.taxableSupplyDate ?? invoice.issueDate ?? null);
    let fx: string[] | null = null;
    if (currency !== home && rate && rateLabel) {
      // ECB rates are quoted as units per euro, so a Slovak document shows
      // them that way round (25,2 CZK/EUR) rather than 0,0397 EUR/CZK.
      const perEuro = home === "EUR";
      const rateText = docNumber(invoice, perEuro ? 1 / rate : rate, { maximumFractionDigits: 4 });
      fx = [
        `${rateLabel} ${rateText} ${perEuro ? `${currency}/${home}` : `${home}/${currency}`}`,
        `${t.vatInHome.replaceAll("{currency}", home)} ${this.formatAmount(invoice, roundTo(totals.totalVat * rate, homeDecimals), home, homeDecimals)}`,
        `${t.totalInHome.replaceAll("{currency}", home)} ${this.formatAmount(invoice, roundTo(totals.totalWithVat * rate, homeDecimals), home, homeDecimals)}`,
      ];
    }
    return {
      showVat,
      byRate: showVat
        ? totals.byRate.map((entry) => ({
            base: `${t.base} ${entry.vatRatePercent}%`,
            amount: this.formatAmount(invoice, entry.totalWithoutVat, currency, decimals),
            vat: `${t.vat} ${this.formatAmount(invoice, entry.vatAmount, currency, decimals)}`,
          }))
        : [],
      label,
      amount: this.formatAmount(invoice, totals.totalWithVat, currency, decimals),
      paid:
        paid > 0
          ? {
              amount: `−${this.formatAmount(invoice, paid, currency, decimals)}`,
              remaining: this.formatAmount(invoice, Math.round((totals.totalWithVat - paid) * 100) / 100, currency, decimals),
            }
          : null,
      fx,
    };
  }

  /** Account, IBAN and SWIFT of a bank transfer: they go next to the QR code that pays into them. */
  private bankRows(t: Labels, invoice: InvoiceRow, tenant: TenantRow, contact: ContactRow): Array<[string, string]> {
    if (invoice.documentType === "quote" || invoice.paymentMethod !== "bank_transfer") return [];
    const rows: Array<[string, string]> = [];
    if (tenant.bankAccountNumber) rows.push([t.account, `${tenant.bankAccountNumber}/${tenant.bankAccountBankCode ?? ""}`]);
    // A domestic payment in the home currency only needs the local account
    // number; IBAN and SWIFT are for payers abroad or in another currency.
    const buyerCountry = contact.addressCountry?.toUpperCase();
    const domestic = invoice.currency === tenantHomeCurrencyOf(tenant) && (!buyerCountry || buyerCountry === tenantTaxCountry(tenant));
    if (domestic && rows.length) return rows;
    const iban = this.iban(tenant);
    if (iban) rows.push(["IBAN", iban]);
    if (tenant.bankAccountSwift) rows.push(["SWIFT", tenant.bankAccountSwift]);
    return rows;
  }


  /**
   * A Finnish seller's reference and virtual barcode under the bank details.
   * A draft has no number yet, so no reference; a demo's account must not
   * reach a bank; sealed amounts leave the barcode out because its amount is
   * the placeholder.
   */
  private finnishRows(invoice: InvoiceRow, tenant: TenantRow, contact: ContactRow, totals: InvoiceVatBreakdown, lang: Lang, draft: boolean): Array<[string, string]> {
    if (draft || tenant.isDemo || invoice.documentType === "quote" || invoice.paymentMethod !== "bank_transfer") return [];
    const due = invoice.status === "paid" ? 0 : Math.max(0, Math.round((totals.totalWithVat - Number(invoice.amountPaid ?? 0)) * 100) / 100);
    const fi = finnishPaymentFor(tenantTaxCountry(tenant), countryPrefsOf(tenant.countryPrefs), {
      invoiceNumber: invoice.invoiceNumber,
      currency: invoice.currency,
      buyerCountry: contact.addressCountry,
      iban: this.iban(tenant),
      amountDue: amountsSealed(invoice) || !asksForPayment(invoice, totals) ? 0 : due,
      dueDate: invoice.dueDate ? invoice.dueDate.toISOString().slice(0, 10) : null,
    });
    if (!fi) return [];
    const labels = FI_PAYMENT_LABELS[lang as keyof typeof FI_PAYMENT_LABELS] ?? FI_PAYMENT_LABELS.en;
    const rows: Array<[string, string]> = [[labels.reference, fi.display]];
    if (fi.virtualBarcode) rows.push([labels.barcode, fi.virtualBarcode]);
    return rows;
  }

  /**
   * "Daň odvede zákazník": a service to a business in another EU state (§29/2c
   * ZDPH) – also from an identified person, who never ticks reverse charge
   * because it charges no VAT; otherwise the domestic reverse-charge note.
   */
  private reverseChargeNote(t: Labels, invoice: InvoiceRow, tenant: TenantRow, contact: ContactRow | undefined, lang: Lang): string | null {
    const kind = reverseChargeNoteKind(invoice, tenant, contact);
    // US sales tax and HK have nothing to shift, so neither the EU nor the Czech wording fits.
    if (hasNoReverseCharge(tenantTaxCountry(tenant))) return null;
    // A pack country prints its own prescribed wording (plus the English line for the buyer abroad).
    const packWording = kind ? reverseChargeWording(tenantTaxCountry(tenant), lang, kind === "eu" ? "cross_border" : "domestic") : null;
    if (packWording) return packWording.join(BILINGUAL_SEPARATOR);
    return kind === "eu" ? t.reverseChargeEu : kind === "domestic" ? t.reverseCharge : null;
  }

  private formatNumber(invoice: InvoiceRow, n: number): string {
    return docNumber(invoice, n);
  }

  /**
   * Amounts are stored with two decimals, so one in a zero-decimal currency
   * can still carry cents (an imported or hand-typed 259.14 JPY). Those are
   * printed, not rounded away, so the document matches its total.
   */
  private formatAmount(invoice: InvoiceRow, amount: number, currency: string, decimals = 2): string {
    const digits = amountFractionDigits(amount, currency, decimals);
    return `${docNumber(invoice, amount, { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${currency}`;
  }

  /** A whole-yen invoice still shows a unit price of 12.5 as it is, up to two decimals. */
  private fractionDigits(n: number): number {
    const cents = Math.round(n * 100);
    return cents % 100 === 0 ? 0 : cents % 10 === 0 ? 1 : 2;
  }
}

/** A converted amount rounded to the currency's printed decimals. */
function roundTo(amount: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(amount * factor) / factor;
}
