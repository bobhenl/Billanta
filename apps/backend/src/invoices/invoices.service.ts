import { randomUUID } from "node:crypto";
import { assertStepUp, stepUpChange } from "../auth/step-up";
import { EINVOICE_EXTENSION, emailEinvoiceFormat } from "./einvoice-attachment";
import { peppolRelevant } from "./peppol-relevance";
import { assertKsefDocument, generateKsefXml, ksefOptions } from "./ksef-input";
import { buildNationalEInvoice, type NationalEInvoiceFormat } from "./national-einvoice";
import { BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, NotFoundException, Optional, UnprocessableEntityException } from "@nestjs/common";
import {
  checkInvoiceRequirements,
  documentKeyWrap,
  documentLanguageOf,
  generateCiiXml,
  generateIsdocXml,
  generateUblInvoiceXml,
  countryPrefsOf,
  finnishReferenceFor,
  generateXRechnungXml,
  homeMarketCountries,
  isLegacyCountry,
  parsePeppolParticipantId,
  validatePeppolInvoice,
  validateXRechnung,
  vatAccountingCurrency,
  type DocumentLanguage,
  type HomeCurrency,
  type PeppolIssue,
  type RequirementIssue,
  type IsdocInvoiceInput,
  type InvoicePdfModel,
  type UblOptions,
  type XRechnungIssue,
} from "@faktur/cz-compliance";
import { and, asc, desc, eq, gt, gte, ilike, inArray, isNotNull, isNull, lt, ne, notInArray, or, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { fuzzyScore } from "../common/fuzzy";
import { getHomeRateDay } from "../exports/home-rates";
import { exchangeRateSettingsOf, isCnbRate, rateModeOf, resolveRateMode, type StoredRateMode } from "./exchange-rate-mode";
import * as schema from "../../drizzle/schema";
import { withIdempotencyKey } from "../common/idempotency";
import { unsupportedCurrencyChange } from "../common/invoice-currency";
import { buildInvoiceEmail, EmailService, type EmailAttachment, type EmailCustomization, type SendInvoiceEmailParams } from "../email/email.service";
import { documentIsSealed, sealedSendPlan } from "../vault/vault-email";
import { emailIsSealed, nameForNotice } from "../vault/sealed-contacts";
import { emailCustomizationOf, emailPrefsOf } from "../tenants/email-prefs";
import { templateValues, templateVarsOf } from "../tenants/template-vars";
import { InvoiceAttachmentsService } from "./invoice-attachments.service";
import { NotificationsService } from "../notifications/notifications.service";
import { AuditService } from "../audit/audit.service";
import { withoutAmounts } from "../audit/audit-visibility";
import { aiDraftDocumentFields } from "../ai/ai-country-context";
import { AiService, type InvoiceSuggestion } from "../ai/ai.service";
import { EetService, type EetPaymentResult } from "../eet/eet.service";
import { transcribeVoiceNote } from "../ai/voice-transcription";
import type { NotificationEvent } from "../notifications/notification-prefs";
import type { EmailLocale } from "../email/email-render";
import { draftNotice } from "./draft-notice";
import type { CreateInvoiceDto, ListInvoicesQuery, UpdateInvoiceDto } from "./dto/create-invoice.dto";
import type { CreateInvoiceDraftDto } from "./dto/create-invoice-draft.dto";
import { InvoicePdfService } from "./invoice-pdf.service";
import {
  allocateInvoiceNumber,
  loadNumberFormats,
  variableSymbolFor,
} from "./invoice-numbering.util";
import { computeInvoiceTotal, computeVatBreakdown, documentTaxRounding, formatInvoiceAmount, lineBase, round2 } from "./invoice-total.util";
import { enumerableCustomFields, hasCustomValue, parseCustomValue } from "./custom-field-options";
import { documentVars } from "./custom-fields";
import { belongsToPartner } from "./partner-filter";
import { taxModelOf } from "../net-income/tax-model";
import { resolveTenantForInvoice } from "../tenants/bank-accounts";
import {
  BUYER_SNAPSHOT_KEYS,
  SELLER_SNAPSHOT_KEYS,
  applyBuyerSnapshot,
  buyerSnapshotOf,
  documentParties,
  sellerSnapshotOf,
  snapshotDiffers,
} from "./party-snapshot";
import { buildIsdocInvoiceInput, buildIsdocInvoiceInputSealed, contactToIsdocParty, tenantToIsdocParty } from "./isdoc-input.builder";
import { assertCanSendEmail, recordEmailSent } from "../abuse/sending-guard";
import { buyerDetailsLinkOf, clientPortalLinkOf, invoiceLinkOf, newShortKey } from "../public-links/public-link";
import { paymentDraftDescriptionAlwaysOf, paymentDraftDescriptionOf } from "../tenants/invoice-form-prefs";
import { BRAND_CREDIT_TENANT_FIELDS, brandCreditFor, creditLangOf } from "./brand-credit";
import { EXTRA_FILE_DRAFT, EXTRA_FILE_PREFIX } from "./invoice-pdf-labels";
import {
  assertHybridPdfCountry,
  assertXRechnungCountry,
  ciiProfileOf,
  hybridCiiOptions,
  leitwegIdFor,
  xrechnungInput,
} from "./xrechnung-input";
import { issueRefusal, requirementsInput } from "./issue-requirements";
import { amountLeftToPay, isRemindableDocument } from "./invoice-reminders.util";
import { appendNoteLine } from "../bank-reconciliation/payment-note";
import { assertLegacyCountry, tenantDocumentDefaults, tenantHomeCurrency, tenantHomeCurrencyOf, tenantTaxCountry } from "../tenants/home-currency";
import type { AuthenticatedUser } from "../tenancy/tenant-context.middleware";
import { lockBlocks } from "./invoice-lock";
import { lockWidens, mayChangeLock, visibilityError } from "../tenancy/visibility";
import { countIssuedDocument } from "../billing/plan-limits";
import { countsAsDocument } from "../billing/usage";
import { assertSealingAllowed, plainOrNull, printedTexts, textFilterVerdict } from "../vault/sealed";
import { AMOUNTS_PLAINTEXT, amountsSealed, assertAmountsReadable, assertAmountsWrite, paymentsOnSeal, refuseSealedAmounts } from "../vault/sealed-amounts";
import {
  assertCardAmount,
  assertPaymentEnvelope,
  assertSealedPayable,
  assertVerdict,
  cardSealStep,
  sealedPaymentSet,
  type SealedPaymentVerdict,
} from "../vault/sealed-payments";

// TODO: once packages/cz-compliance is ready, ARES-resolve
// counterparty_ico / counterparty_name_raw into a real `contacts` row here
// instead of leaving contactId null on drafts:
// import { lookupIco } from "@faktur/cz-compliance";

type TenantDb = PostgresJsDatabase<typeof schema>;

/**
 * `review`: the draft lands in `pending_review` with a "draft ready" ping.
 * "mcp": written by an AI assistant over MCP (src/mcp/), with the same AI
 * marker as the AI-service drafts, because AI never issues: a person checks
 * it in the dashboard first. "order": a platform's paid order that could
 * not be issued on its own (src/order-invoices/order-issuing.ts).
 */
export interface DraftOptions {
  review?: "mcp" | "order";
}

/** The fields the browser may send as ciphertext (Důvěrný režim). */
function sealableValues(dto: Pick<UpdateInvoiceDto, "note_above" | "note_below" | "internal_note" | "line_items" | "buyer_contact_person">): unknown[] {
  return [dto.note_above, dto.note_below, dto.internal_note, dto.buyer_contact_person, ...(dto.line_items ?? []).map((i) => i.description)];
}
type InvoiceRow = typeof schema.invoices.$inferSelect;

type LineItemRow = typeof schema.invoiceLineItems.$inferSelect;
type LineItemInput = NonNullable<UpdateInvoiceDto["line_items"]>[number];

/**
 * Category "amounts": the item envelopes in the input's line order, for the
 * browser to fill in the numbers. `depositIsTotal`: the final invoice of a
 * paid proforma, which `proformaDeposit` would credit with its paid sum. A
 * sealed one records no paid sum (it would be the total in plain), so the
 * browser puts the opened total there instead.
 */
type SealedInputAmounts = { items: string[]; reverseCharge: boolean; depositIsTotal: boolean };
export function sealedInputAmounts(
  invoice: Pick<InvoiceRow, "encAmounts" | "reverseCharge" | "documentType" | "status">,
  lineItems: Pick<LineItemRow, "encAmounts">[],
  related: { documentType: string; status?: string | null } | null | undefined,
): SealedInputAmounts | null {
  if (!amountsSealed(invoice)) return null;
  return {
    items: lineItems.map((i) => i.encAmounts ?? ""),
    reverseCharge: invoice.reverseCharge,
    depositIsTotal: invoice.status === "paid" && proformaDeposit({ documentType: invoice.documentType, amountPaid: "1" }, related) > 0,
  };
}

/**
 * The browser's envelopes for a credit note of a sealed invoice: one per item
 * and all under the invoice's document key, so the client link of the
 * invoice opens the credit note too and nothing sealed with another key (or
 * the company key) slips in. The server cannot check the negation itself;
 * the draft is reviewed and issued by a person like any other.
 */
export function assertSealedCreditNote(
  source: Pick<InvoiceRow, "encAmounts">,
  items: Pick<LineItemRow, "encAmounts">[],
  sealed: { encAmounts: string; items: string[] },
): void {
  if (sealed.items.length !== items.length) throw new BadRequestException("amounts_mismatch");
  const wrap = documentKeyWrap(source.encAmounts);
  if (!wrap || [sealed.encAmounts, ...sealed.items].some((e) => documentKeyWrap(e) !== wrap)) {
    throw new BadRequestException("document_key_mismatch");
  }
}

/** The line a payment draft gets when the payment says nothing about what was paid for. */
export const PAYMENT_DRAFT_PLACEHOLDER = "Platba PayPal";

export const ISSUABLE_STATUSES: ReadonlyArray<InvoiceRow["status"]> = ["draft", "pending_review"];

/** Document number prefixes printed into the notes of a derived document. */
const DOCUMENT_LABEL_CS: Record<InvoiceRow["documentType"], string> = {
  invoice: "faktury",
  proforma: "zálohové faktury",
  credit_note: "opravného daňového dokladu",
  quote: "cenové nabídky",
};

function lineItemValues(tenantId: string, invoiceId: string, items: LineItemInput[]) {
  return items.map((item, index) => ({
    tenantId,
    invoiceId,
    description: item.description,
    quantity: item.quantity.toString(),
    unit: item.unit || null,
    code: item.code || null,
    unitPrice: item.unit_price.toString(),
    vatRate: item.vat_rate != null ? item.vat_rate.toString() : null,
    discountPercent: (item.discount_percent ?? 0).toString(),
    encAmounts: item.enc_amounts ?? null,
    sortOrder: index,
  }));
}

/** The person-editable columns of a draft, from a (partial) DTO. */
function invoiceFieldValues(dto: UpdateInvoiceDto) {
  const v: Partial<typeof schema.invoices.$inferInsert> = {};
  if (dto.document_type !== undefined) v.documentType = dto.document_type;
  if (dto.related_invoice_id !== undefined) v.relatedInvoiceId = dto.related_invoice_id ?? null;
  if (dto.contact_id !== undefined) v.contactId = dto.contact_id ?? null;
  if (dto.buyer_contact_person !== undefined) v.buyerContactPerson = dto.buyer_contact_person || null;
  if (dto.issue_date !== undefined) v.issueDate = dto.issue_date;
  if (dto.due_date !== undefined) v.dueDate = dto.due_date ?? null;
  if (dto.taxable_supply_date !== undefined) v.taxableSupplyDate = dto.taxable_supply_date ?? null;
  if (dto.currency !== undefined) v.currency = dto.currency.toUpperCase();
  if (dto.bank_account_id !== undefined) v.bankAccountId = dto.bank_account_id ?? null;
  if (dto.exchange_rate !== undefined) v.exchangeRate = dto.exchange_rate == null ? null : dto.exchange_rate.toFixed(10);
  if (dto.payment_method !== undefined) v.paymentMethod = dto.payment_method;
  if (dto.payment_method_label !== undefined) v.paymentMethodLabel = dto.payment_method_label || null;
  if (dto.payment_instructions !== undefined) v.paymentInstructions = dto.payment_instructions || null;
  if (dto.variable_symbol !== undefined) v.variableSymbol = dto.variable_symbol || null;
  if (dto.constant_symbol !== undefined) v.constantSymbol = dto.constant_symbol || null;
  if (dto.specific_symbol !== undefined) v.specificSymbol = dto.specific_symbol || null;
  if (dto.order_number !== undefined) v.orderNumber = dto.order_number || null;
  if (dto.note_above !== undefined) v.noteAbove = dto.note_above || null;
  if (dto.note_below !== undefined) v.noteBelow = dto.note_below || null;
  if (dto.internal_note !== undefined) v.internalNote = dto.internal_note || null;
  if (dto.issue_place !== undefined) v.issuePlace = dto.issue_place || null;
  if (dto.issued_by_name !== undefined) v.issuedByName = dto.issued_by_name || null;
  if (dto.custom_fields !== undefined) v.customFields = dto.custom_fields;
  if (dto.amount_paid !== undefined) v.amountPaid = (dto.amount_paid ?? 0).toFixed(2);
  if (dto.language !== undefined) v.language = dto.language;
  if (dto.reverse_charge !== undefined) v.reverseCharge = dto.reverse_charge;
  if (dto.reverse_charge_code !== undefined) v.reverseChargeCode = dto.reverse_charge_code ?? null;
  // A code left over from a ticked box would confuse a later KH export.
  if (dto.reverse_charge === false) v.reverseChargeCode = null;
  return v;
}

/**
 * Whether a document may be in this state without a customer: a draft may
 * (the customer can still be picked, or fill in their own details through
 * the "Poslat odběrateli k doplnění údajů" link), an issued document never.
 * Returns the error to show, or null when it is fine.
 */
export function customerRequiredError(action: "save_draft" | "issue" | "edit_issued", contactId: string | null | undefined): string | null {
  if (contactId) return null;
  if (action === "save_draft") return null;
  return action === "issue" ? "Invoice has no contact – assign one before issuing" : "An issued document must keep its customer";
}

/**
 * Edit-with-reason of an issued document: a different rate than the stored
 * one makes it `manual` (no "Kurz ČNB k …" claim for a rate that is not
 * ČNB's). A hidden conversion stays hidden, an untouched rate stays as it was.
 */
export function rateModeAfterEdit(
  invoice: Pick<InvoiceRow, "exchangeRate" | "exchangeRateMode">,
  values: Partial<typeof schema.invoices.$inferInsert>,
): Partial<typeof schema.invoices.$inferInsert> {
  if (values.exchangeRate === undefined) return {};
  const before = invoice.exchangeRate == null ? null : Number(invoice.exchangeRate);
  const after = values.exchangeRate == null ? null : Number(values.exchangeRate);
  if (before === after || after == null || invoice.exchangeRateMode === "none") return {};
  return { exchangeRateMode: "manual", exchangeRateDate: null };
}

/**
 * `rateModeAfterEdit`, except that a new rate equal to the official one for
 * the document's day (the "Načíst z ČNB" button; ECB or the home list of a
 * pack company) is stored as that list's rate with its list day instead of
 * as a plain typed rate.
 */
export async function rateAfterEdit(
  invoice: Pick<InvoiceRow, "currency" | "exchangeRate" | "exchangeRateMode" | "taxableSupplyDate" | "issueDate">,
  values: Partial<typeof schema.invoices.$inferInsert>,
  home: HomeCurrency = "CZK",
): Promise<Partial<typeof schema.invoices.$inferInsert>> {
  const change = rateModeAfterEdit(invoice, values);
  if (change.exchangeRateMode !== "manual" || values.exchangeRate == null) return change;
  const currency = (values.currency ?? invoice.currency).toUpperCase();
  const supply = values.taxableSupplyDate !== undefined ? values.taxableSupplyDate : invoice.taxableSupplyDate;
  const day = supply ?? values.issueDate ?? invoice.issueDate;
  if (currency === home || !day) return change;
  const official = await getHomeRateDay(home, currency, new Date(day));
  if (!official || !isCnbRate(Number(values.exchangeRate), official.rate)) return change;
  // CZK rates keep the 6 decimals ČNB-era documents have; EUR per HUF needs more.
  return { exchangeRate: official.rate.toFixed(home === "CZK" ? 6 : 10), exchangeRateMode: rateModeOf(official.source), exchangeRateDate: official.date };
}

/** Per-field audit entries ("seller.dic: CZ1 → CZ2") between two party snapshots. */
function snapshotChanges(prefix: string, from: unknown, to: unknown, keys: readonly string[]) {
  const a = (from ?? {}) as Record<string, unknown>;
  const b = (to ?? {}) as Record<string, unknown>;
  return keys
    .filter((k) => (a[k] ?? null) !== (b[k] ?? null))
    .map((k) => ({ field: `${prefix}.${k}`, from: a[k] ?? null, to: b[k] ?? null }));
}

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * What a paid proforma already covered on the final invoice made from it
 * ("Uhrazeno zálohou"), for the e-invoice's prepaid / paid-deposits amount.
 * Zero for anything else: a later payment on the invoice itself is not a deposit.
 */
export function proformaDeposit(
  invoice: Pick<InvoiceRow, "documentType" | "amountPaid">,
  related: { documentType: string; status?: string | null } | null | undefined,
): number {
  if (invoice.documentType !== "invoice" || related?.documentType !== "proforma" || related.status !== "paid") return 0;
  return Math.max(0, round2(Number(invoice.amountPaid ?? 0)));
}

/**
 * "overdue" is not stored: an issued invoice whose due date has passed.
 * Only documents that ask for money can be late, so not a quote or a credit note.
 */
export function isOverdue(invoice: Pick<InvoiceRow, "status" | "dueDate" | "documentType">): boolean {
  return (
    invoice.status === "issued" &&
    isRemindableDocument(invoice.documentType) &&
    invoice.dueDate != null &&
    new Date(invoice.dueDate) < startOfToday()
  );
}

/** Maps the AI microservice's bare channel identifier to this backend's
 * `invoice_source` enum value. See the long comment in
 * `dto/create-invoice-draft.dto.ts` for why these two vocabularies differ. */
function toInvoiceSource(channel: "telegram" | "whatsapp"): "ai_telegram" | "ai_whatsapp" {
  return channel === "telegram" ? "ai_telegram" : "ai_whatsapp";
}

/** Drafts written by AI from a voice note or a chat message; issuing one stamps `ai_draft_reviewed_at`. */
export const AI_SOURCES = ["ai_telegram", "ai_whatsapp", "ai_voice"] as const;

function isAiSource(source: InvoiceRow["source"]): boolean {
  return (AI_SOURCES as readonly string[]).includes(source);
}

/** The payment method a draft made from a received payment shows: a bank row is a transfer, Stripe a card. */
export function paymentDraftMethod(provider: "PayPal" | "Stripe" | "Banka") {
  if (provider === "Banka") return { paymentMethod: "bank_transfer" as const, paymentMethodLabel: null };
  if (provider === "Stripe") return { paymentMethod: "card" as const, paymentMethodLabel: null };
  return { paymentMethod: "other" as const, paymentMethodLabel: "PayPal" };
}

@Injectable()
export class InvoicesService {
  constructor(
    private readonly emailService: EmailService,
    private readonly invoicePdfService: InvoicePdfService,
    @Optional() private readonly attachmentsService?: InvoiceAttachmentsService,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly audit?: AuditService,
    @Optional() private readonly ai?: AiService,
    @Optional() private readonly eet?: EetService,
  ) {}

  /** One line in the document's history (Settings → Historie změn). */
  private async log(
    db: TenantDb,
    invoice: Pick<InvoiceRow, "id" | "tenantId" | "invoiceNumber" | "documentType"> & Partial<Pick<InvoiceRow, "encAmounts">>,
    action: string,
    changes?: { field: string; from: unknown; to: unknown }[],
    reason?: string | null,
  ) {
    await this.audit?.record(db, invoice.tenantId, {
      entityType: "invoice",
      entityId: invoice.id,
      // The number only; the UI adds the translated document type.
      entityLabel: invoice.invoiceNumber ?? null,
      action,
      // Sealed amounts are not in the history either, not even the plain ones from before sealing.
      changes: amountsSealed(invoice) ? withoutAmounts(changes) : changes,
      reason,
    });
  }

  /** Settings → Notifikace for one invoice event (fire-and-forget). */
  /** `title` as a function is worded in the company's language (cs / sk / en) once the notification knows it. */
  private ping(
    invoice: typeof schema.invoices.$inferSelect,
    kind: NotificationEvent,
    title: string | ((locale: EmailLocale) => { title: string; body?: string }),
    body?: string,
  ) {
    const link = `/invoices/${invoice.id}`;
    this.notifications?.notify(invoice.tenantId, kind, typeof title === "function" ? (locale) => ({ ...title(locale), link }) : { title, body, link });
  }

  /**
   * Settings → E-maily applied to one outgoing email: the company's subject,
   * text, sender name, reply-to, and — for the invoice email — the PDF,
   * ISDOC and the invoice's own attachments marked "send with email".
   */
  /**
   * The /i/, /c/ and /d/ path segments as the customer gets them: a readable
   * prefix (Settings → Faktury) plus the secret key. Company name as on the
   * document, like the {link} variable in the e-mail text.
   */
  private async publicLinks(
    db: TenantDb,
    invoice: typeof schema.invoices.$inferSelect,
    contact?: typeof schema.contacts.$inferSelect | null,
  ) {
    const [live] = await db
      .select({
        companyName: schema.tenants.companyName,
        publicProfile: schema.tenants.publicProfile,
        invoiceFormPrefs: schema.tenants.invoiceFormPrefs,
      })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, invoice.tenantId))
      .limit(1);
    const { tenant, contact: buyer } = documentParties(invoice, live ?? {}, contact);
    return {
      public: invoiceLinkOf(tenant, invoice),
      // The same link without the custom name, so the editor can preview "back to default".
      publicDefault: invoiceLinkOf(tenant, { ...invoice, publicSlug: null }),
      portal: buyer ? clientPortalLinkOf(tenant, buyer) : null,
      buyerDetails: invoice.buyerDetailsToken ? buyerDetailsLinkOf(tenant, invoice, invoice.buyerDetailsToken) : null,
    };
  }

  private async emailCustomization(
    db: TenantDb,
    tenantId: string,
    invoice: typeof schema.invoices.$inferSelect,
    contact: typeof schema.contacts.$inferSelect,
    kind: "invoice" | "reminder",
    opts: { sealed?: boolean } = {},
  ): Promise<EmailCustomization> {
    const [liveTenant] = await db.select().from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
    const prefs = emailPrefsOf(liveTenant?.emailPrefs);
    const attachments: EmailAttachment[] = [];
    const lineItems = await db.select().from(schema.invoiceLineItems).where(eq(schema.invoiceLineItems.invoiceId, invoice.id));
    // An encrypted document: the server can make neither file (both print its texts).
    if (kind === "invoice" && invoice.invoiceNumber && !opts.sealed) {
      const base = invoiceFileBase(invoice);
      if (prefs.attachPdf) {
        attachments.push({ filename: `${base}.pdf`, content: await this.generateInvoicePdf(db, tenantId, invoice.id), contentType: "application/pdf" });
      }
      // ISDOC is Czech; elsewhere the country's (or the company's chosen) format, or none.
      const format = emailEinvoiceFormat(tenantTaxCountry(liveTenant), liveTenant?.countryPrefs, prefs.attachIsdoc, invoice.documentType);
      if (format) {
        const xml =
          format === "isdoc"
            ? await this.generateInvoiceIsdoc(db, tenantId, invoice.id)
            : format === "xrechnung"
              ? await this.generateInvoiceXRechnung(db, tenantId, invoice.id)
              : await this.generateInvoiceUbl(db, tenantId, invoice.id);
        attachments.push({ filename: `${base}${EINVOICE_EXTENSION[format]}`, content: Buffer.from(xml, "utf8"), contentType: "application/xml" });
      }
    }
    if (kind === "invoice" && this.attachmentsService) {
      attachments.push(...(await this.attachmentsService.forEmail(db, invoice.id)));
    }
    const breakdown = computeVatBreakdown(lineItems, { reverseCharge: invoice.reverseCharge, taxRounding: documentTaxRounding(tenantTaxCountry(liveTenant), invoice.currency) });
    // {company}, {ico}, {iban}, {customer}… as on the document (its snapshot, if issued).
    const tenant = liveTenant ? documentParties(invoice, await resolveTenantForInvoice(db, liveTenant, invoice), contact).tenant : undefined;
    const buyer = applyBuyerSnapshot(contact, invoice.buyerSnapshot);
    const vars = {
      ...templateValues(tenant, invoice, buyer),
      // A sealed document's sums here are placeholders: {amount} and friends print as "–".
      ...documentVars(invoice.customFields, breakdown, invoice.amountPaid, templateVarsOf(liveTenant?.templateVars), (n) =>
        amountsSealed(invoice) ? "–" : formatInvoiceAmount(n, invoice.currency),
      ).formatted,
    };
    // Sender name and reply-to stay the company's current ones.
    return { ...emailCustomizationOf(prefs, kind, liveTenant, buyer.legalName, vars), attachments };
  }

  /**
   * The invoice list: every invoice column plus the customer's name and the
   * computed totals, so the dashboard and API clients never have to fetch
   * line items row by row. RLS restricts all of it to the current tenant.
   */
  async list(db: TenantDb, query: ListInvoicesQuery = {}, tenantId?: string) {
    const conditions = [];
    if (query.type) conditions.push(eq(schema.invoices.documentType, query.type));
    if (query.contact_id) conditions.push(eq(schema.invoices.contactId, query.contact_id));
    if (query.contact_color) conditions.push(eq(schema.contacts.color, query.contact_color));
    if (query.status === "overdue") {
      conditions.push(eq(schema.invoices.status, "issued"), lt(schema.invoices.dueDate, startOfToday()));
    } else if (query.status) {
      conditions.push(eq(schema.invoices.status, query.status));
    }
    if (query.payment_method) conditions.push(eq(schema.invoices.paymentMethod, query.payment_method));
    if (query.currency) conditions.push(eq(schema.invoices.currency, query.currency));
    if (query.sent === "no") conditions.push(isNull(schema.invoices.sentAt));
    if (query.sent === "yes") conditions.push(isNotNull(schema.invoices.sentAt));
    if (query.viewed === "no") conditions.push(eq(schema.invoices.publicViewCount, 0));
    if (query.viewed === "yes") conditions.push(gt(schema.invoices.publicViewCount, 0));
    if (query.from || query.to) {
      const column = {
        issue: schema.invoices.issueDate,
        due: schema.invoices.dueDate,
        paid: schema.invoices.paidAt,
        taxable: schema.invoices.taxableSupplyDate,
        sent: schema.invoices.sentAt,
        created: schema.invoices.createdAt,
      }[query.date_field ?? "issue"];
      if (query.from) conditions.push(gte(column, new Date(`${query.from}T00:00:00Z`)));
      // `to` is inclusive: everything before the start of the next day.
      if (query.to) conditions.push(lt(column, new Date(Date.parse(`${query.to}T00:00:00Z`) + 86_400_000)));
    }

    if (query.source === "ai") conditions.push(inArray(schema.invoices.source, [...AI_SOURCES]));
    else if (query.source) conditions.push(eq(schema.invoices.source, query.source));
    if (query.language) conditions.push(eq(schema.invoices.language, query.language));
    if (query.reverse_charge) conditions.push(eq(schema.invoices.reverseCharge, query.reverse_charge === "yes"));
    if (query.paid_state === "full") conditions.push(eq(schema.invoices.status, "paid"));
    if (query.paid_state === "unpaid") conditions.push(eq(schema.invoices.amountPaid, "0"), inArray(schema.invoices.status, ["issued", "draft", "pending_review"]));
    if (query.paid_state === "partial") conditions.push(gt(schema.invoices.amountPaid, "0"), eq(schema.invoices.status, "issued"));
    if (query.overdue_days) {
      conditions.push(
        eq(schema.invoices.status, "issued"),
        lt(schema.invoices.dueDate, new Date(startOfToday().getTime() - (query.overdue_days - 1) * 86_400_000)),
      );
    }
    if (query.reminded === "yes") conditions.push(gt(schema.invoices.reminderCount, 0));
    if (query.reminded === "no") conditions.push(eq(schema.invoices.reminderCount, 0));
    if (query.internal_note === "yes") conditions.push(sql`coalesce(trim(${schema.invoices.internalNote}), '') <> ''`);
    if (query.internal_note === "no") conditions.push(sql`coalesce(trim(${schema.invoices.internalNote}), '') = ''`);
    if (query.client_response === "none") conditions.push(isNull(schema.invoices.clientResponse));
    else if (query.client_response) conditions.push(eq(schema.invoices.clientResponse, query.client_response));
    if (query.bank_account_id) conditions.push(eq(schema.invoices.bankAccountId, query.bank_account_id));
    if (query.attachments) {
      const has = sql`exists (select 1 from ${schema.invoiceAttachments} where ${schema.invoiceAttachments.invoiceId} = ${schema.invoices.id})`;
      conditions.push(query.attachments === "yes" ? has : sql`not ${has}`);
    }

    if (query.symbol) {
      const like = `%${query.symbol}%`;
      conditions.push(
        or(
          ilike(schema.invoices.variableSymbol, like),
          ilike(schema.invoices.constantSymbol, like),
          ilike(schema.invoices.specificSymbol, like),
        )!,
      );
    }
    if (query.order_number) conditions.push(ilike(schema.invoices.orderNumber, `%${query.order_number}%`));
    if (query.issued_by) conditions.push(eq(schema.invoices.issuedByUserId, query.issued_by));
    // "Abroad" is relative to the company: outside CZ/SK for a Czech or Slovak one, outside its own country for a pack one.
    if (query.country === "foreign") conditions.push(notInArray(schema.contacts.addressCountry, homeMarketCountries(await this.taxCountry(db))));
    else if (query.country) conditions.push(eq(schema.contacts.addressCountry, query.country));
    if (query.needs_attention) conditions.push(eq(schema.invoices.needsAttention, query.needs_attention === "yes"));
    if (query.has_custom_fields === "yes") conditions.push(sql`jsonb_array_length(${schema.invoices.customFields}) > 0`);
    if (query.has_custom_fields === "no") conditions.push(sql`jsonb_array_length(${schema.invoices.customFields}) = 0`);
    if (query.related) {
      const linked = sql`(${schema.invoices.relatedInvoiceId} is not null or exists (select 1 from invoices r where r.related_invoice_id = ${schema.invoices.id}))`;
      conditions.push(query.related === "yes" ? linked : sql`not ${linked}`);
    }

    const allRows = await db
      .select({ invoice: schema.invoices, contactName: schema.contacts.legalName, contactIco: schema.contacts.ico, contactColor: schema.contacts.color })
      .from(schema.invoices)
      .leftJoin(schema.contacts, eq(schema.contacts.id, schema.invoices.contactId))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(schema.invoices.createdAt));
    // Text search runs here rather than in SQL so it can ignore accents and
    // forgive a typo ("novak" finds "Novák", "fakturka" finds "Faktůrka").
    const q = query.q?.trim();
    const note = query.note?.trim();
    const customField = query.custom_field?.trim();
    const customValue = parseCustomValue(query.custom_value);
    // Důvěrný režim: documents whose encrypted texts might match come back marked, for the browser to check.
    const candidates = query.sealed === "candidates";
    const pending = new Map<string, ("note" | "item")[]>();
    const passes = (id: string, part: "note" | "item", plainHit: boolean, texts: unknown[]) => {
      const verdict = textFilterVerdict(plainHit, texts, candidates);
      if (verdict === "pending") pending.set(id, [...(pending.get(id) ?? []), part]);
      return verdict !== "miss";
    };
    const rows = allRows.filter(
      (r) =>
        (!q || fuzzyScore(q, [r.invoice.invoiceNumber, r.contactName, r.contactIco, r.invoice.variableSymbol, r.invoice.orderNumber]) > 0) &&
        (!customField || fuzzyScore(customField, (r.invoice.customFields ?? []).flatMap((f) => [f.label, f.value])) > 0) &&
        (!customValue || hasCustomValue(r.invoice.customFields, customValue)) &&
        (!note ||
          passes(
            r.invoice.id,
            "note",
            // Encrypted notes are left out: fuzzy matching would find words in random base64.
            fuzzyScore(note, [plainOrNull(r.invoice.internalNote), plainOrNull(r.invoice.noteAbove), plainOrNull(r.invoice.noteBelow), r.invoice.clientResponseNote]) > 0,
            [r.invoice.internalNote, r.invoice.noteAbove, r.invoice.noteBelow],
          )),
    );
    // A null split means the company's default shares, so the partner filter needs the tax model.
    const partnerId = query.partner;
    const partners =
      partnerId && tenantId
        ? taxModelOf((await db.select({ taxModel: schema.tenants.taxModel }).from(schema.tenants).where(eq(schema.tenants.id, tenantId)))[0]?.taxModel).partners
        : null;
    const partnerRows = partnerId && partners ? rows.filter((r) => belongsToPartner(r.invoice, partners, partnerId)) : rows;

    const ids = partnerRows.map((r) => r.invoice.id);
    const items = ids.length
      ? await db.select().from(schema.invoiceLineItems).where(inArray(schema.invoiceLineItems.invoiceId, ids))
      : [];
    const itemsByInvoice = new Map<string, LineItemRow[]>();
    for (const item of items) {
      const list = itemsByInvoice.get(item.invoiceId) ?? [];
      list.push(item);
      itemsByInvoice.set(item.invoiceId, list);
    }

    // Line-item filters: a VAT rate or a text in any item of the document.
    const item = query.item?.trim();
    const itemRows =
      query.vat_rate === undefined && !item
        ? partnerRows
        : partnerRows.filter((r) => {
            const lines = itemsByInvoice.get(r.invoice.id) ?? [];
            return (
              (query.vat_rate === undefined || lines.some((l) => l.vatRate !== null && Number(l.vatRate) === query.vat_rate)) &&
              (!item ||
                passes(
                  r.invoice.id,
                  "item",
                  lines.some((l) => fuzzyScore(item, [plainOrNull(l.description), l.code]) > 0),
                  lines.map((l) => l.description),
                ))
            );
          });

    const country = await this.taxCountry(db);
    const list = itemRows.map(({ invoice, contactName, contactIco, contactColor }) => {
      const sealed = amountsSealed(invoice);
      const totals = computeVatBreakdown(itemsByInvoice.get(invoice.id) ?? [], {
        reverseCharge: invoice.reverseCharge,
        taxRounding: documentTaxRounding(country, invoice.currency),
      });
      return {
        ...invoice,
        contactName,
        contactIco,
        contactColor,
        // Sealed amounts: null, not the placeholder's 0; the browser opens `encAmounts`.
        totalWithoutVat: sealed ? null : totals.totalWithoutVat,
        totalVat: sealed ? null : totals.totalVat,
        total: sealed ? null : totals.totalWithVat,
        isOverdue: isOverdue(invoice),
        ...(pending.has(invoice.id) ? { sealedPending: pending.get(invoice.id)! } : {}),
      };
    });
    // Totals come from the line items, so the amount range applies here.
    const { amount_min: min, amount_max: max, net_min: netMin, net_max: netMax, due_min: dueMin } = query;
    // A sealed total matches no amount bound: the server can't tell.
    const within = (value: number | null, lo?: number, hi?: number) =>
      value == null ? lo === undefined && hi === undefined : (lo === undefined || value >= lo) && (hi === undefined || value <= hi);
    return list.filter(
      (r) =>
        within(r.total, min, max) &&
        within(r.totalWithoutVat, netMin, netMax) &&
        (dueMin === undefined ||
          (r.total != null && ["issued", "draft", "pending_review"].includes(r.status) && Number(r.total) - Number(r.amountPaid) >= dueMin)),
    );
  }

  private async requireContact(db: TenantDb, contactId: string) {
    const [contact] = await db
      .select({ id: schema.contacts.id, contactPerson: schema.contacts.contactPerson })
      .from(schema.contacts)
      .where(eq(schema.contacts.id, contactId))
      .limit(1);
    if (!contact) throw new NotFoundException("Contact not found");
    return contact;
  }

  private async requireInvoice(db: TenantDb, id: string) {
    const [invoice] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, id)).limit(1);
    if (!invoice) throw new NotFoundException(`Invoice ${id} not found`);
    return invoice;
  }

  /** A credit note must point at an issued invoice of this tenant. */
  private async checkRelated(db: TenantDb, documentType: InvoiceRow["documentType"], relatedId?: string | null) {
    if (documentType === "credit_note" && !relatedId) {
      throw new BadRequestException("A credit note must reference the invoice it corrects (related_invoice_id)");
    }
    if (!relatedId) return null;
    const related = await this.requireInvoice(db, relatedId);
    if (documentType === "credit_note" && (related.documentType !== "invoice" || !related.invoiceNumber)) {
      throw new BadRequestException("A credit note can only correct an issued invoice");
    }
    return related;
  }

  /**
   * A person-typed draft from the dashboard form or the public API. The
   * contact must belong to this tenant — RLS hides other tenants' contacts,
   * so a foreign id simply isn't found. A draft may have no contact yet
   * (`customerRequiredError`); issuing it still needs one.
   */
  async create(
    db: TenantDb,
    tenantId: string,
    dto: CreateInvoiceDto,
    source: "manual" | "api" = "manual",
    idempotencyKey: string | null = null,
    opts: DraftOptions = {},
  ) {
    return withIdempotencyKey(
      db,
      tenantId,
      idempotencyKey,
      "invoice",
      () => this.insertDraft(db, tenantId, dto, source, opts),
      (invoice) => invoice.id,
      // The first try's draft may since have been deleted; the client must not resend it either way.
      (id) =>
        this.requireInvoice(db, id).catch((error: unknown) => {
          if (error instanceof NotFoundException) throw new ConflictException({ error: "idempotent_resource_deleted" });
          throw error;
        }),
    );
  }

  private async insertDraft(db: TenantDb, tenantId: string, dto: CreateInvoiceDto, source: "manual" | "api", opts: DraftOptions = {}) {
    const missing = customerRequiredError("save_draft", dto.contact_id);
    if (missing) throw new BadRequestException(missing);
    const contact = dto.contact_id ? await this.requireContact(db, dto.contact_id) : null;
    const related = await this.checkRelated(db, dto.document_type, dto.related_invoice_id);
    await assertSealingAllowed(db, tenantId, sealableValues(dto));
    await assertAmountsWrite(db, tenantId, { encAmounts: dto.enc_amounts ?? null, amountPaid: dto.amount_paid, items: lineItemValues(tenantId, "", dto.line_items) }, null);

    // A Slovak or pack-country company gets its own currency and language, not CZK and Czech.
    const defaults = dto.currency === undefined || dto.language === undefined ? await tenantDocumentDefaults(db, tenantId) : null;

    // No db.transaction here: `db` is the request's own transaction (tenant
    // context is SET LOCAL inside it), so the inserts are already atomic.
    const [invoice] = await db
      .insert(schema.invoices)
      .values({
        ...(defaults && { currency: defaults.currency, language: defaults.language }),
        ...invoiceFieldValues(dto),
        tenantId,
        contactId: dto.contact_id ?? null,
        // An API caller that leaves it out gets the customer's own contact person, like the form.
        ...(dto.buyer_contact_person === undefined && { buyerContactPerson: contact?.contactPerson ?? null }),
        issueDate: dto.issue_date ?? new Date(),
        encAmounts: dto.enc_amounts ?? null,
        status: opts.review ? "pending_review" : "draft",
        source,
        rawAiPayload: opts.review === "mcp" ? { prefilledByAi: true, channel: opts.review } : dto.source_ai ? { prefilledByAi: true } : null,
        // A credit note or advance settlement of a locked invoice names the same client: it keeps the lock.
        ...(related?.accessLock && { accessLock: related.accessLock, accessLockUserId: related.accessLockUserId }),
      })
      .returning();

    await db.insert(schema.invoiceLineItems).values(lineItemValues(tenantId, invoice.id, dto.line_items));

    if (dto.template_id) {
      await db
        .update(schema.invoiceTemplates)
        .set({ usageCount: sql`${schema.invoiceTemplates.usageCount} + 1`, lastUsedAt: new Date() })
        .where(eq(schema.invoiceTemplates.id, dto.template_id));
    }
    await this.log(db, invoice, "created");
    if (opts.review) this.ping(invoice, "draft_ready", (l) => draftNotice(l, "review"));
    return invoice;
  }

  /**
   * Edit a draft — or, with `edit_reason`, an issued or paid document
   * ("Přesto upravit"): the number stays, every changed field goes to the
   * audit log together with the reason. The usual way to correct an issued
   * invoice is still a credit note; this is for typos and similar.
   */
  async update(db: TenantDb, tenantId: string, id: string, dto: UpdateInvoiceDto) {
    const invoice = await this.requireInvoice(db, id);
    const reason = dto.edit_reason?.trim() || null;
    const issued = !ISSUABLE_STATUSES.includes(invoice.status);
    if (issued) {
      if (invoice.status === "cancelled") throw new BadRequestException("A cancelled document cannot be edited");
      if (!reason) {
        throw new BadRequestException("An issued document can only be edited with a reason (edit_reason)");
      }
      if (dto.document_type !== undefined && dto.document_type !== invoice.documentType) {
        throw new BadRequestException("The type of an issued document cannot be changed");
      }
      if (dto.related_invoice_id !== undefined && (dto.related_invoice_id ?? null) !== invoice.relatedInvoiceId) {
        throw new BadRequestException("The linked document of an issued document cannot be changed");
      }
      if (dto.contact_id !== undefined) {
        const missing = customerRequiredError("edit_issued", dto.contact_id);
        if (missing) throw new BadRequestException(missing);
      }
    }
    if (unsupportedCurrencyChange(invoice.currency, dto.currency)) throw new BadRequestException("unsupported_currency");
    const newContact = dto.contact_id ? await this.requireContact(db, dto.contact_id) : null;
    const documentType = dto.document_type ?? invoice.documentType;
    const relatedId = dto.related_invoice_id !== undefined ? dto.related_invoice_id : invoice.relatedInvoiceId;
    await this.checkRelated(db, documentType, relatedId);
    await assertSealingAllowed(db, tenantId, sealableValues(dto), async () => [
      ...printedTexts(invoice, []),
      invoice.internalNote,
      invoice.buyerContactPerson,
      ...(await db.select({ description: schema.invoiceLineItems.description }).from(schema.invoiceLineItems).where(eq(schema.invoiceLineItems.invoiceId, id))).map((i) => i.description),
    ]);

    const values = invoiceFieldValues(dto);
    let carriedPayment: string | null = null;
    // Category "amounts": the envelopes travel with the items, and the server
    // never sums a sealed document (vault/sealed-amounts.ts).
    if (dto.line_items) {
      await assertAmountsWrite(db, tenantId, { encAmounts: dto.enc_amounts ?? null, amountPaid: dto.amount_paid, items: lineItemValues(tenantId, id, dto.line_items) }, invoice);
      values.encAmounts = dto.enc_amounts ?? null;
      if (!amountsSealed(invoice) && amountsSealed(values)) {
        const paid = paymentsOnSeal(invoice, dto.enc_paid);
        Object.assign(values, paid.set);
        carriedPayment = paid.carry;
        if (carriedPayment) assertPaymentEnvelope({ ...invoice, encAmounts: values.encAmounts ?? null }, carriedPayment);
      } else if (dto.enc_paid !== undefined) {
        throw new BadRequestException(AMOUNTS_PLAINTEXT);
      }
    } else if (dto.enc_amounts !== undefined || dto.enc_paid !== undefined || (amountsSealed(invoice) && Number(dto.amount_paid ?? 0) !== 0)) {
      throw new BadRequestException(AMOUNTS_PLAINTEXT);
    }
    // Another customer picked without a contact person in the request: the
    // old customer's person must not stay on the document.
    if (dto.contact_id !== undefined && (dto.contact_id ?? null) !== invoice.contactId && dto.buyer_contact_person === undefined) {
      values.buyerContactPerson = newContact?.contactPerson ?? null;
    }
    // A rate changed by hand on an issued document is no longer the official
    // or annual rate it was printed as; label it as a plain rate from now on.
    if (issued && values.exchangeRate !== undefined) Object.assign(values, await rateAfterEdit(invoice, values, await tenantHomeCurrency(db, tenantId)));
    const changes = this.audit?.diff(invoice as Record<string, unknown>, values as Record<string, unknown>) ?? [];
    if (issued) changes.push(...(await this.snapshotAfterEdit(db, tenantId, invoice, values)));

    if (dto.line_items) {
      const oldItems = await db
        .select()
        .from(schema.invoiceLineItems)
        .where(eq(schema.invoiceLineItems.invoiceId, id))
        .orderBy(asc(schema.invoiceLineItems.sortOrder));
      const newItems = lineItemValues(tenantId, id, dto.line_items);
      const describe = (rows: { description: string; quantity: string | number; unit?: string | null; unitPrice: string | number }[]) =>
        rows.map((r) => `${r.description} – ${Number(r.quantity)}${r.unit ? ` ${r.unit}` : ""} × ${Number(r.unitPrice)}`);
      const fromItems = describe(oldItems);
      const toItems = describe(newItems);
      if (JSON.stringify(fromItems) !== JSON.stringify(toItems)) changes.push({ field: "lineItems", from: fromItems, to: toItems });
      const oldTotal = round2(computeInvoiceTotal(oldItems, { reverseCharge: invoice.reverseCharge }));
      const newTotal = round2(
        computeInvoiceTotal(newItems as unknown as typeof oldItems, { reverseCharge: values.reverseCharge ?? invoice.reverseCharge }),
      );
      // A sealed side sums to 0 here: no total to compare, and none to log.
      if (oldTotal !== newTotal && !amountsSealed(invoice) && !amountsSealed(values)) {
        changes.push({ field: "total", from: oldTotal, to: newTotal });
        // A paid document stays paid in full at its new total.
        if (invoice.status === "paid") values.amountPaid = newTotal.toFixed(2);
      }
      await db.delete(schema.invoiceLineItems).where(eq(schema.invoiceLineItems.invoiceId, id));
      await db.insert(schema.invoiceLineItems).values(newItems);
    }

    const [updated] = await db
      .update(schema.invoices)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(schema.invoices.id, id))
      .returning();
    if (carriedPayment) {
      // What was paid before sealing, as one undated payment (the plain columns never had a date per payment).
      await db.insert(schema.invoiceSealedPayments).values({ tenantId, invoiceId: id, paidAt: null, encAmount: carriedPayment });
    }

    if (changes.length > 0 || reason) await this.log(db, updated, issued ? "edited_issued" : "updated", changes, reason);
    return updated;
  }

  /**
   * Editing an issued document never refreshes its snapshot from today's
   * details on its own. Only what the edit itself changes is re-taken: a
   * different customer chosen, or a different payment account / currency.
   * Documents without a snapshot (issued before it existed) stay without one.
   */
  private async snapshotAfterEdit(
    db: TenantDb,
    tenantId: string,
    invoice: InvoiceRow,
    values: Partial<typeof schema.invoices.$inferInsert>,
  ) {
    const changes: { field: string; from: unknown; to: unknown }[] = [];
    const contactId = values.contactId !== undefined ? values.contactId : invoice.contactId;
    if (invoice.buyerSnapshot && contactId !== invoice.contactId) {
      const [contact] = contactId ? await db.select().from(schema.contacts).where(eq(schema.contacts.id, contactId)).limit(1) : [];
      values.buyerSnapshot = contact ? buyerSnapshotOf(contact) : null;
      changes.push(...snapshotChanges("buyer", invoice.buyerSnapshot, values.buyerSnapshot, BUYER_SNAPSHOT_KEYS));
    }
    const bankAccountId = values.bankAccountId !== undefined ? values.bankAccountId : invoice.bankAccountId;
    const currency = values.currency ?? invoice.currency;
    if (invoice.sellerSnapshot && (bankAccountId !== invoice.bankAccountId || currency !== invoice.currency)) {
      const [tenant] = await db.select().from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
      if (tenant) {
        const payee = await resolveTenantForInvoice(db, tenant, { bankAccountId: bankAccountId ?? null, currency });
        const bank = {
          bankAccountNumber: payee.bankAccountNumber,
          bankAccountBankCode: payee.bankAccountBankCode,
          bankAccountIban: payee.bankAccountIban,
          bankAccountSwift: payee.bankAccountSwift,
        };
        values.sellerSnapshot = { ...(invoice.sellerSnapshot as Record<string, unknown>), ...bank };
        changes.push(...snapshotChanges("seller", invoice.sellerSnapshot, values.sellerSnapshot, Object.keys(bank)));
      }
    }
    return changes;
  }

  /** Delete a draft that never got a number. */
  async remove(db: TenantDb, id: string) {
    const invoice = await this.requireInvoice(db, id);
    if (!ISSUABLE_STATUSES.includes(invoice.status) || invoice.invoiceNumber) {
      throw new BadRequestException("Only an unissued draft can be deleted – cancel an issued document instead");
    }
    const [child] = await db
      .select({ id: schema.invoices.id })
      .from(schema.invoices)
      .where(eq(schema.invoices.relatedInvoiceId, id))
      .limit(1);
    if (child) throw new BadRequestException("Another document refers to this draft");
    await db.delete(schema.invoiceLineItems).where(eq(schema.invoiceLineItems.invoiceId, id));
    await db.delete(schema.invoices).where(eq(schema.invoices.id, id));
    await this.log(db, invoice, "deleted");
    return { deleted: true };
  }

  /**
   * Everything the invoice detail page shows: the invoice, its customer,
   * line items with per-line totals, the VAT recapitulation, and the
   * documents linked to it in either direction (the quote it came from,
   * its credit notes, the final invoice of a proforma…).
   */
  /** The tax country of the request's company (RLS leaves only its row). */
  private async taxCountry(db: TenantDb): Promise<string> {
    const [row] = await db.select({ country: schema.tenants.country }).from(schema.tenants).limit(1);
    return tenantTaxCountry(row);
  }

  async detail(db: TenantDb, id: string) {
    const invoice = await this.requireInvoice(db, id);
    const [contact] = invoice.contactId
      ? await db.select().from(schema.contacts).where(eq(schema.contacts.id, invoice.contactId)).limit(1)
      : [];
    const items = await db
      .select()
      .from(schema.invoiceLineItems)
      .where(eq(schema.invoiceLineItems.invoiceId, id))
      .orderBy(asc(schema.invoiceLineItems.sortOrder));
    const totals = computeVatBreakdown(items, {
      reverseCharge: invoice.reverseCharge,
      taxRounding: documentTaxRounding(await this.taxCountry(db), invoice.currency),
    });

    const relatedRows = await db
      .select({
        id: schema.invoices.id,
        documentType: schema.invoices.documentType,
        invoiceNumber: schema.invoices.invoiceNumber,
        status: schema.invoices.status,
        issueDate: schema.invoices.issueDate,
        relatedInvoiceId: schema.invoices.relatedInvoiceId,
      })
      .from(schema.invoices)
      .where(
        invoice.relatedInvoiceId
          ? or(eq(schema.invoices.relatedInvoiceId, id), eq(schema.invoices.id, invoice.relatedInvoiceId))
          : eq(schema.invoices.relatedInvoiceId, id),
      );

    // The document keeps the parties as they were on its issue date; the page
    // notes it when today's Fakturační údaje or contact say something else.
    const [liveTenant] = invoice.sellerSnapshot
      ? await db.select().from(schema.tenants).where(eq(schema.tenants.id, invoice.tenantId)).limit(1)
      : [];
    const payee = liveTenant ? await resolveTenantForInvoice(db, liveTenant, invoice) : null;

    return {
      invoice: { ...invoice, isOverdue: isOverdue(invoice) },
      /** Path segments for the copy-link buttons and previews. */
      links: await this.publicLinks(db, invoice, contact),
      /** The live contact (link, e-mail for sending). */
      contact: contact ?? null,
      /** The buyer as printed on the document. */
      buyer: contact ? applyBuyerSnapshot(contact, invoice.buyerSnapshot) : null,
      snapshot: {
        sellerDiffers: snapshotDiffers(invoice.sellerSnapshot, payee, SELLER_SNAPSHOT_KEYS),
        buyerDiffers: snapshotDiffers(invoice.buyerSnapshot, contact, BUYER_SNAPSHOT_KEYS),
      },
      items: items.map((item) => ({
        ...item,
        lineTotalWithoutVat: round2(lineBase(item)),
      })),
      totals,
      /** Category "amounts": `totals` and the line totals are placeholders, the browser opens the real ones. */
      amountsSealed: amountsSealed(invoice),
      parent: relatedRows.find((r) => r.id === invoice.relatedInvoiceId) ?? null,
      children: relatedRows.filter((r) => r.relatedInvoiceId === id),
    };
  }

  /**
   * Record a payment. Without `amount` the document is paid in full; with it
   * the amount is added to `amountPaid` and the document stays issued
   * ("částečně uhrazeno") until the sum reaches the total. `fee` and
   * `receivedCzk` add up over partial payments, so the detail can show the
   * net margin after provider fees and currency conversion.
   *
   * `opts.eet` only from the "Mark as paid" route: a payment entered by hand
   * may be a kontaktní platba for EET 2.0, while bank matching, card checkout
   * and demo seeding never are. The result then carries `eet`.
   */
  async markPaid(
    db: TenantDb,
    id: string,
    paidAt?: Date,
    amount?: number,
    net: { fee?: number; receivedCzk?: number } = {},
    opts: { eet?: boolean } = {},
  ): Promise<(InvoiceRow & { eet?: EetPaymentResult }) | undefined> {
    const invoice = await this.requireInvoice(db, id);
    if (invoice.status !== "issued") {
      throw new BadRequestException("Only an issued, unpaid document can be marked as paid");
    }
    if (invoice.documentType === "quote") throw new BadRequestException("A quote is not paid");
    if (amountsSealed(invoice)) return this.markSealedPaid(db, invoice, paidAt, amount, net);
    const lineItems = await db.select().from(schema.invoiceLineItems).where(eq(schema.invoiceLineItems.invoiceId, id));
    const total = round2(computeInvoiceTotal(lineItems, { reverseCharge: invoice.reverseCharge }));
    const paidSoFar = round2(Number(invoice.amountPaid) + (amount ?? total));
    const full = amount == null || paidSoFar >= total - 0.005;
    const netSet = {
      ...(net.fee ? { paymentFees: round2(Number(invoice.paymentFees) + net.fee).toFixed(2) } : {}),
      ...(net.receivedCzk ? { receivedCzk: round2(Number(invoice.receivedCzk ?? 0) + net.receivedCzk).toFixed(2) } : {}),
    };
    const [updated] = await db
      .update(schema.invoices)
      .set(
        full
          ? { status: "paid", paidAt: paidAt ?? new Date(), amountPaid: total.toFixed(2), ...netSet, updatedAt: new Date() }
          : { amountPaid: paidSoFar.toFixed(2), ...netSet, updatedAt: new Date() },
      )
      .where(eq(schema.invoices.id, id))
      .returning();
    if (updated && full) this.ping(updated, "invoice_paid", `Faktura ${updated.invoiceNumber ?? ""} je zaplacená`.replace("  ", " "));
    if (updated) {
      await this.log(db, updated, full ? "marked_paid" : "partial_payment", [
        { field: "amountPaid", from: Number(invoice.amountPaid), to: Number(updated.amountPaid) },
      ]);
    }
    if (updated && opts.eet && this.eet) {
      const eet = await this.eet.recordInvoicePayment(db, invoice, updated, { receivedCzk: net.receivedCzk, paidAt });
      return { ...updated, eetPok: eet.recorded && eet.status === "confirmed" && eet.pok ? eet.pok : updated.eetPok, eet };
    }
    return updated;
  }

  /**
   * Paid in full is all the server records for sealed amounts: it knows no
   * total to compare a partial payment with, and a paid sum, fee or received
   * amount stored in plain would give the total away.
   */
  private async markSealedPaid(db: TenantDb, invoice: InvoiceRow, paidAt?: Date, amount?: number, net: { fee?: number; receivedCzk?: number } = {}) {
    if (amount != null || net.fee || net.receivedCzk) throw new ConflictException("amounts_sealed");
    const [updated] = await db
      .update(schema.invoices)
      .set({ status: "paid", paidAt: paidAt ?? new Date(), sealedPaymentState: null, cardAmount: null, updatedAt: new Date() })
      .where(and(eq(schema.invoices.id, invoice.id), eq(schema.invoices.status, "issued")))
      .returning();
    if (updated) {
      this.ping(updated, "invoice_paid", `Faktura ${updated.invoiceNumber ?? ""} je zaplacená`.replace("  ", " "));
      await this.log(db, updated, "marked_paid");
    }
    return updated;
  }

  /** The sealed payments of one document, oldest first; the browser opens the sums. */
  async listSealedPayments(db: TenantDb, id: string) {
    await this.requireInvoice(db, id);
    const p = schema.invoiceSealedPayments;
    return db
      .select({
        id: p.id,
        paidAt: p.paidAt,
        variableSymbol: p.variableSymbol,
        bankTransactionId: p.bankTransactionId,
        encAmount: p.encAmount,
        createdAt: p.createdAt,
      })
      .from(p)
      .where(eq(p.invoiceId, id))
      .orderBy(asc(p.createdAt));
  }

  /**
   * Issued documents with sealed amounts that still wait for money, with
   * their payments, for the browser's bank matching: it opens the totals and
   * compares them with the open bank transactions (the server cannot).
   */
  async openSealedDocuments(db: TenantDb) {
    const i = schema.invoices;
    const docs = await db
      .select({
        id: i.id,
        invoiceNumber: i.invoiceNumber,
        documentType: i.documentType,
        variableSymbol: i.variableSymbol,
        currency: i.currency,
        issueDate: i.issueDate,
        dueDate: i.dueDate,
        encAmounts: i.encAmounts,
      })
      .from(i)
      .where(and(eq(i.status, "issued"), isNotNull(i.encAmounts), inArray(i.documentType, ["invoice", "proforma"])))
      .orderBy(asc(i.dueDate))
      .limit(500);
    const ids = docs.map((d) => d.id);
    const payments = ids.length
      ? await db
          .select({ invoiceId: schema.invoiceSealedPayments.invoiceId, encAmount: schema.invoiceSealedPayments.encAmount })
          .from(schema.invoiceSealedPayments)
          .where(inArray(schema.invoiceSealedPayments.invoiceId, ids))
          .orderBy(asc(schema.invoiceSealedPayments.createdAt))
      : [];
    return docs.map((d) => ({ ...d, payments: payments.filter((p) => p.invoiceId === d.id).map((p) => p.encAmount) }));
  }

  /**
   * Records one payment of a sealed document: its sum as an envelope under
   * the document key, the date, and optionally the bank transaction it came
   * from (linked like a manual match). `verdict` is what the browser computed
   * from the opened total and payments; the server only checks it fits.
   */
  async addSealedPayment(
    db: TenantDb,
    tenantId: string,
    userId: string | null,
    id: string,
    input: { encAmount: string; paidAt: Date; bankTransactionId?: string | null; verdict: SealedPaymentVerdict },
  ) {
    const invoice = await this.requireInvoice(db, id);
    assertSealedPayable(invoice, "add");
    assertPaymentEnvelope(invoice, input.encAmount);
    assertVerdict(input.verdict, 1);
    let variableSymbol = invoice.variableSymbol ?? null;
    if (input.bankTransactionId) {
      const [tx] = await db
        .select()
        .from(schema.bankTransactions)
        .where(eq(schema.bankTransactions.id, input.bankTransactionId))
        .limit(1);
      if (!tx) throw new NotFoundException("Bank transaction not found");
      if ((tx.matchedInvoiceId && tx.matchedInvoiceId !== id) || tx.matchedExpenseId) throw new ConflictException("transaction_already_matched");
      if (tx.currency !== invoice.currency) throw new BadRequestException("currency_mismatch");
      variableSymbol = tx.variableSymbol ?? variableSymbol;
      await db
        .update(schema.bankTransactions)
        .set({ matchedInvoiceId: id, status: "matched", appliedRuleId: null, matchedExpenseId: null })
        .where(eq(schema.bankTransactions.id, tx.id));
    }
    const [payment] = await db
      .insert(schema.invoiceSealedPayments)
      .values({
        tenantId,
        invoiceId: id,
        paidAt: input.paidAt.toISOString().slice(0, 10),
        variableSymbol,
        bankTransactionId: input.bankTransactionId ?? null,
        encAmount: input.encAmount,
        createdBy: userId,
      })
      .returning();
    const [updated] = await db
      .update(schema.invoices)
      .set({ ...sealedPaymentSet(input.verdict, invoice, input.paidAt), updatedAt: new Date() })
      .where(eq(schema.invoices.id, id))
      .returning();
    if (input.verdict === "paid") this.ping(updated, "invoice_paid", `Faktura ${updated.invoiceNumber ?? ""} je zaplacená`.replace("  ", " "));
    await this.log(db, updated, input.verdict === "paid" ? "marked_paid" : "partial_payment");
    return { invoice: updated, payment };
  }

  /** Removes one sealed payment; `verdict` is the browser's state without it. */
  async deleteSealedPayment(db: TenantDb, id: string, paymentId: string, verdict: SealedPaymentVerdict) {
    const invoice = await this.requireInvoice(db, id);
    assertSealedPayable(invoice, "remove");
    const p = schema.invoiceSealedPayments;
    const [removed] = await db
      .delete(p)
      .where(and(eq(p.id, paymentId), eq(p.invoiceId, id)))
      .returning();
    if (!removed) throw new NotFoundException("Payment not found");
    const [counted] = await db.select({ left: sql<number>`count(*)::int` }).from(p).where(eq(p.invoiceId, id));
    assertVerdict(verdict, Number(counted?.left ?? 0));
    if (removed.bankTransactionId) {
      // The transaction goes back to the unmatched list, as when a manual match is undone.
      await db
        .update(schema.bankTransactions)
        .set({ matchedInvoiceId: null, status: "unmatched" })
        .where(and(eq(schema.bankTransactions.id, removed.bankTransactionId), eq(schema.bankTransactions.matchedInvoiceId, id)));
    }
    const [updated] = await db
      .update(schema.invoices)
      .set({ ...sealedPaymentSet(verdict, invoice, invoice.paidAt ?? new Date()), updatedAt: new Date() })
      .where(eq(schema.invoices.id, id))
      .returning();
    await this.log(db, updated, verdict === "unpaid" ? "marked_unpaid" : "payment_removed");
    return { invoice: updated };
  }

  /**
   * "Povolit platbu kartou" on a sealed document: the user opts to store the
   * amount to charge in plain for this one document, because Stripe charges
   * a number. The history records that it was revealed, not the amount.
   */
  async setCardAmount(db: TenantDb, id: string, amount: number | null) {
    const invoice = await this.requireInvoice(db, id);
    assertCardAmount(invoice, amount);
    const [updated] = await db
      .update(schema.invoices)
      .set({ cardAmount: amount == null ? null : amount.toFixed(2), updatedAt: new Date() })
      .where(eq(schema.invoices.id, id))
      .returning();
    await this.log(db, updated, amount == null ? "card_amount_removed" : "card_amount_revealed");
    return { id, cardAmount: updated.cardAmount };
  }

  /**
   * Card payments of sealed documents that wait for a browser to seal them
   * (0118), with the plain amount and fee Stripe charged and the document's
   * envelope, so the browser finds the document key. One document, or all
   * of the company for the pass after unlocking.
   */
  async cardPaymentsToSeal(db: TenantDb, invoiceId?: string) {
    if (invoiceId) await this.requireInvoice(db, invoiceId);
    const s = schema.cardPaymentSessions;
    const i = schema.invoices;
    return db
      .select({
        id: s.id,
        invoiceId: s.invoiceId,
        invoiceNumber: i.invoiceNumber,
        encAmounts: i.encAmounts,
        amount: s.amount,
        fee: s.fee,
        currency: s.currency,
        paidAt: s.paidAt,
      })
      .from(s)
      .innerJoin(i, eq(i.id, s.invoiceId))
      .where(and(eq(s.sealState, "pending"), isNotNull(i.encAmounts), invoiceId ? eq(s.invoiceId, invoiceId) : undefined))
      .orderBy(asc(s.paidAt))
      .limit(200);
  }

  /**
   * Turns a waiting card payment into a sealed payment of its document: the
   * browser sealed the amount and fee under the document key, the server
   * checks the envelope as for any payment and then forgets both numbers.
   * The document's state does not change; the card payment booked it already.
   */
  async sealCardPayment(db: TenantDb, tenantId: string, userId: string | null, id: string, cardPaymentId: string, encAmount: string) {
    const invoice = await this.requireInvoice(db, id);
    assertSealedPayable(invoice, "remove");
    assertPaymentEnvelope(invoice, encAmount);
    const s = schema.cardPaymentSessions;
    const find = async () => (await db.select().from(s).where(and(eq(s.id, cardPaymentId), eq(s.invoiceId, id))).limit(1))[0];
    const sealedOf = async (row: { sealedPaymentId: string | null } | undefined) => {
      if (!row?.sealedPaymentId) return { sealed: false, payment: null };
      const [payment] = await db.select().from(schema.invoiceSealedPayments).where(eq(schema.invoiceSealedPayments.id, row.sealedPaymentId));
      return { sealed: false, payment: payment ?? null };
    };
    const session = await find();
    if (cardSealStep(session) === "done") return sealedOf(session);
    // The state guard lets one of two racing tabs seal it; the other gets the first one's result.
    const [claimed] = await db
      .update(s)
      .set({ sealState: "sealed", amount: null, fee: null })
      .where(and(eq(s.id, cardPaymentId), eq(s.invoiceId, id), eq(s.sealState, "pending")))
      .returning();
    if (!claimed) {
      const again = await find();
      cardSealStep(again);
      return sealedOf(again);
    }
    const [payment] = await db
      .insert(schema.invoiceSealedPayments)
      .values({
        tenantId,
        invoiceId: id,
        paidAt: (claimed.paidAt ?? new Date()).toISOString().slice(0, 10),
        variableSymbol: invoice.variableSymbol ?? null,
        encAmount,
        createdBy: userId,
      })
      .returning();
    await db.update(s).set({ sealedPaymentId: payment.id }).where(eq(s.id, cardPaymentId));
    return { sealed: true, payment };
  }

  /**
   * Unlocking needs the same fresh re-auth as opening, plus a step-up (it
   * takes a protection away); locking does not.
   */
  async setLock(db: TenantDb, id: string, locked: boolean, user: AuthenticatedUser) {
    const invoice = await this.requireInvoice(db, id);
    if (Boolean(invoice.lockedAt) === locked) return { id, locked };
    if (!locked && lockBlocks(invoice.lockedAt, user)) throw new HttpException("invoice_locked", 423);
    const stepUp = locked ? null : assertStepUp(user);
    const [updated] = await db
      .update(schema.invoices)
      .set(locked ? { lockedAt: new Date(), lockedBy: user.id } : { lockedAt: null, lockedBy: null })
      .where(eq(schema.invoices.id, id))
      .returning();
    await this.log(db, updated, locked ? "locked" : "unlocked", stepUp ? [stepUpChange(stepUp)] : undefined);
    return { id, locked };
  }

  /**
   * The padlock: who besides the holder and the company owner sees the
   * document, with its items, files and matched payments (member_visibility).
   * null lifts it. Locked by its creator or a manager, then changed only by
   * the holder or the company owner; 403 `visibility_owner_only` otherwise.
   */
  async setAccessLock(db: TenantDb, id: string, level: schema.AccessLockLevel | null, user: AuthenticatedUser) {
    const invoice = await this.requireInvoice(db, id);
    if (!mayChangeLock(user, { person: invoice.createdByUserId, accessLock: invoice.accessLock, accessLockUserId: invoice.accessLockUserId })) {
      throw new ForbiddenException("visibility_owner_only");
    }
    if (invoice.accessLock === level) return { id, accessLock: level };
    // Showing it to more people needs a step-up; locking it only hides it.
    const stepUp = lockWidens(invoice.accessLock, level) ? assertStepUp(user) : null;
    const holder = level ? user.id : null;
    try {
      await db.update(schema.invoices).set({ accessLock: level, accessLockUserId: holder }).where(eq(schema.invoices.id, id));
    } catch (error) {
      throw visibilityError(error);
    }
    await this.log(db, invoice, level ? "made_private" : "made_shared", [
      { field: "accessLock", from: invoice.accessLock, to: level },
      ...(holder !== invoice.accessLockUserId ? [{ field: "accessLockUserId", from: invoice.accessLockUserId, to: holder }] : []),
      ...(stepUp ? [stepUpChange(stepUp)] : []),
    ]);
    return { id, accessLock: level };
  }

  /** `opts.eet`: from the "Undo payment" route, sales recorded in EET are reversed with a negative record. */
  async markUnpaid(db: TenantDb, id: string, opts: { eet?: boolean } = {}): Promise<(InvoiceRow & { eet?: EetPaymentResult }) | undefined> {
    const invoice = await this.requireInvoice(db, id);
    if (invoice.status !== "paid") throw new BadRequestException("The document is not marked as paid");
    // Sealed payments go with it, as a plain amount_paid goes back to 0.
    if (amountsSealed(invoice)) {
      await db.delete(schema.invoiceSealedPayments).where(eq(schema.invoiceSealedPayments.invoiceId, id));
      // A card payment nobody sealed yet goes too, and its plain numbers with it.
      await db
        .update(schema.cardPaymentSessions)
        .set({ sealState: "dropped", amount: null, fee: null })
        .where(and(eq(schema.cardPaymentSessions.invoiceId, id), eq(schema.cardPaymentSessions.sealState, "pending")));
    }
    const [updated] = await db
      .update(schema.invoices)
      .set({
        status: "issued",
        paidAt: null,
        amountPaid: "0",
        paymentFees: "0",
        receivedCzk: null,
        sealedPaymentState: null,
        cardAmount: null,
        updatedAt: new Date(),
      })
      .where(eq(schema.invoices.id, id))
      .returning();
    await this.log(db, updated, "marked_unpaid");
    if (updated && opts.eet && this.eet) {
      const eet = await this.eet.recordInvoiceReversal(db, updated);
      return { ...updated, eetPok: eet.recorded && eet.status === "confirmed" ? null : updated.eetPok, eet };
    }
    return updated;
  }

  /**
   * Issues a new secret link for the client view (/i/{token}); the old one
   * stops working at once. For a link that reached the wrong person or
   * leaked with an e-mail. Already sent e-mails keep the old, now dead link.
   */
  async rotatePublicToken(db: TenantDb, id: string) {
    const invoice = await this.requireInvoice(db, id);
    const [updated] = await db
      .update(schema.invoices)
      // Both secrets, so neither the old UUID link nor the old short one keeps working.
      .set({ publicToken: randomUUID(), publicKey: newShortKey(), updatedAt: new Date() })
      .where(eq(schema.invoices.id, id))
      .returning();
    await this.log(db, invoice, "link_rotated");
    return { id: updated.id, publicToken: updated.publicToken, link: (await this.publicLinks(db, updated)).public };
  }

  /**
   * The user's own name in front of the link key (`slug` already normalised
   * by `customSlugSchema`; null goes back to the Settings prefix). Only the
   * key is a secret, so links sent with the old name keep opening.
   */
  async setPublicSlug(db: TenantDb, id: string, slug: string | null) {
    const invoice = await this.requireInvoice(db, id);
    let row = invoice;
    if ((invoice.publicSlug ?? null) !== slug) {
      [row] = await db
        .update(schema.invoices)
        .set({ publicSlug: slug, updatedAt: new Date() })
        .where(eq(schema.invoices.id, id))
        .returning();
      await this.log(db, invoice, "link_renamed", [{ field: "publicSlug", from: invoice.publicSlug ?? null, to: slug }]);
    }
    const links = await this.publicLinks(db, row);
    return { id: row.id, publicSlug: row.publicSlug, link: links.public, defaultLink: links.publicDefault };
  }

  /**
   * Cancel ("stornovat") an issued document. Its number stays used — CZ law
   * forbids reusing it — and an invoice that was already reported for VAT
   * should be corrected with a credit note instead; the UI says so.
   */
  async cancel(db: TenantDb, id: string) {
    const invoice = await this.requireInvoice(db, id);
    if (invoice.status === "cancelled") return invoice;
    if (ISSUABLE_STATUSES.includes(invoice.status)) {
      throw new BadRequestException("A draft is deleted, not cancelled");
    }
    const [updated] = await db
      .update(schema.invoices)
      .set({ status: "cancelled", cancelledAt: new Date(), updatedAt: new Date() })
      .where(eq(schema.invoices.id, id))
      .returning();
    await this.log(db, updated, "cancelled");
    return updated;
  }

  /**
   * Creates a new draft from an existing document:
   *   - quote → invoice or proforma (same items),
   *   - proforma → final invoice ("Uhrazeno zálohou č. …"; issued as paid
   *     when the proforma was paid),
   *   - invoice → credit note (same items with negated quantities, to be
   *     trimmed down to what is actually being corrected).
   * The source document is linked via `relatedInvoiceId` and left as is.
   *
   * With sealed amounts the server cannot negate anything, so the credit note
   * comes with `sealed`: the envelopes the browser negated and sealed again
   * under the invoice's document key. The other conversions copy the
   * envelopes as they are.
   */
  async convert(
    db: TenantDb,
    tenantId: string,
    id: string,
    to: "invoice" | "credit_note" | "proforma",
    sealed?: { encAmounts: string; items: string[] },
  ) {
    const source = await this.requireInvoice(db, id);
    const allowed: Record<InvoiceRow["documentType"], string[]> = {
      quote: ["invoice", "proforma"],
      proforma: ["invoice"],
      invoice: ["credit_note"],
      credit_note: [],
    };
    if (!allowed[source.documentType].includes(to)) {
      throw new BadRequestException(`A ${source.documentType} cannot be converted to a ${to}`);
    }
    if (source.status === "cancelled") throw new BadRequestException("The document is cancelled");
    if (source.documentType !== "quote" && !source.invoiceNumber) {
      throw new BadRequestException("Issue the document first");
    }
    if (!source.contactId) throw new BadRequestException("The document has no customer");
    // A credit note negates the amounts, which the server cannot do inside an
    // envelope: without the browser's negated envelopes it is refused.
    if (to === "credit_note" && !sealed) refuseSealedAmounts(source);
    if (sealed && (to !== "credit_note" || !amountsSealed(source))) throw new BadRequestException("amounts_not_sealed");

    const items = await db
      .select()
      .from(schema.invoiceLineItems)
      .where(eq(schema.invoiceLineItems.invoiceId, id))
      .orderBy(asc(schema.invoiceLineItems.sortOrder));

    if (sealed) assertSealedCreditNote(source, items, sealed);

    const [tenant] = await db.select().from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
    const dueDays = tenant?.defaultDueDays ?? 14;
    const today = new Date();
    const sourceLabel = source.invoiceNumber
      ? `${DOCUMENT_LABEL_CS[source.documentType]} č. ${source.invoiceNumber}`
      : DOCUMENT_LABEL_CS[source.documentType];
    const noteAbove =
      to === "credit_note"
        ? `Opravný daňový doklad k ${sourceLabel}. Důvod opravy: `
        : source.documentType === "proforma"
          ? `Vyúčtování ${sourceLabel}.${source.status === "paid" ? " Uhrazeno zálohou." : ""}`
          : (source.noteAbove ?? null);

    const [draft] = await db
      .insert(schema.invoices)
      .values({
        tenantId,
        contactId: source.contactId,
        buyerContactPerson: source.buyerContactPerson,
        documentType: to,
        relatedInvoiceId: source.id,
        currency: source.currency,
        issueDate: today,
        dueDate: new Date(today.getTime() + dueDays * 86_400_000),
        paymentMethod: source.paymentMethod,
        paymentMethodLabel: source.paymentMethodLabel,
        paymentInstructions: source.paymentInstructions,
        constantSymbol: source.constantSymbol,
        specificSymbol: source.specificSymbol,
        orderNumber: source.orderNumber,
        issuePlace: source.issuePlace,
        issuedByName: source.issuedByName,
        customFields: source.customFields,
        noteAbove,
        noteBelow: source.noteBelow,
        language: source.language,
        reverseCharge: source.reverseCharge,
        reverseChargeCode: source.reverseChargeCode,
        bankAccountId: source.bankAccountId,
        // Sealed amounts are copied as they are (or negated by the browser for
        // a credit note): same document key, so the draft opens with the vault key.
        encAmounts: sealed?.encAmounts ?? source.encAmounts,
        status: "draft",
        source: "manual",
      })
      .returning();

    if (items.length > 0) {
      await db.insert(schema.invoiceLineItems).values(
        items.map((item, index) => ({
          tenantId,
          invoiceId: draft.id,
          description: item.description,
          // A sealed item's plain quantity is the placeholder 1; its envelope holds the negated one.
          quantity: to === "credit_note" && !sealed ? (-Number(item.quantity)).toString() : item.quantity,
          unit: item.unit,
          code: item.code,
          unitPrice: item.unitPrice,
          vatRate: item.vatRate,
          discountPercent: item.discountPercent,
          encAmounts: sealed ? sealed.items[index] : item.encAmounts,
          sortOrder: index,
        })),
      );
    }
    await this.log(db, source, `converted_${to}`);
    await this.log(db, draft, "created");
    return draft;
  }

  /**
   * Line-item typeahead: descriptions this tenant has invoiced before that
   * contain the query, most recent first, each with the price and VAT rate
   * it was last billed at — so a repeat item is one pick instead of three
   * fields. Plain SQL over the tenant's own history; no AI involved.
   */
  /** List-like custom fields and their values, for the filter dropdown. */
  async customFieldOptions(db: TenantDb) {
    const rows = await db
      .select({ customFields: schema.invoices.customFields })
      .from(schema.invoices)
      .where(sql`jsonb_array_length(${schema.invoices.customFields}) > 0`);
    return enumerableCustomFields(rows.map((r) => r.customFields));
  }

  /**
   * Plain descriptions used lately, without a query: while a document is
   * being encrypted, what is typed must not reach the server, so the browser
   * filters this list itself (with the encrypted history it opened).
   */
  async recentItemSuggestions(db: TenantDb) {
    const rows = await db
      .select({
        description: schema.invoiceLineItems.description,
        unitPrice: schema.invoiceLineItems.unitPrice,
        vatRate: schema.invoiceLineItems.vatRate,
        unit: schema.invoiceLineItems.unit,
        lastUsed: schema.invoiceLineItems.createdAt,
      })
      .from(schema.invoiceLineItems)
      .where(sql`${schema.invoiceLineItems.description} NOT LIKE 'enc:v1:%' AND trim(${schema.invoiceLineItems.description}) <> '' AND ${schema.invoiceLineItems.encAmounts} IS NULL`)
      .orderBy(desc(schema.invoiceLineItems.createdAt))
      .limit(2000);
    const seen = new Set<string>();
    return rows
      .filter((r) => !seen.has(r.description) && seen.add(r.description))
      .slice(0, 300)
      .map(({ description, unitPrice, vatRate, unit, lastUsed }) => ({
        description,
        unit,
        unitPrice: Number(unitPrice),
        vatRate: vatRate == null ? null : Number(vatRate),
        lastUsed: lastUsed.toISOString(),
      }));
  }

  async itemSuggestions(db: TenantDb, rawQuery: string) {
    const q = rawQuery.trim();
    if (q.length < 2) return [];
    const escaped = q.replace(/[\\%_]/g, (c) => `\\${c}`);
    const rows = await db
      .selectDistinctOn([schema.invoiceLineItems.description], {
        description: schema.invoiceLineItems.description,
        unitPrice: schema.invoiceLineItems.unitPrice,
        vatRate: schema.invoiceLineItems.vatRate,
        unit: schema.invoiceLineItems.unit,
        lastUsed: schema.invoiceLineItems.createdAt,
      })
      .from(schema.invoiceLineItems)
      // Encrypted descriptions can't be suggested, and must not match as base64.
      .where(
        and(
          ilike(schema.invoiceLineItems.description, `%${escaped}%`),
          sql`${schema.invoiceLineItems.description} NOT LIKE 'enc:v1:%'`,
          isNull(schema.invoiceLineItems.encAmounts),
        ),
      )
      .orderBy(schema.invoiceLineItems.description, desc(schema.invoiceLineItems.createdAt))
      .limit(30);
    return rows
      .sort((a, b) => b.lastUsed.getTime() - a.lastUsed.getTime())
      .slice(0, 8)
      .map(({ description, unitPrice, vatRate, unit, lastUsed }) => ({
        description,
        unit,
        unitPrice: Number(unitPrice),
        vatRate: vatRate == null ? null : Number(vatRate),
        // Lets the browser rank these together with suggestions from encrypted items.
        lastUsed: lastUsed.toISOString(),
      }));
  }

  /**
   * "Duplicate": an existing invoice as the starting point for a new one —
   * the same customer, currency, payment term (due minus issue date) and
   * line items. Nothing is written; the form shows it and the person saves
   * a fresh draft with today's dates.
   */
  async duplicateTemplate(db: TenantDb, id: string) {
    const [invoice] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, id)).limit(1);
    if (!invoice) throw new NotFoundException("Invoice not found");
    const [contact] = invoice.contactId
      ? await db.select().from(schema.contacts).where(eq(schema.contacts.id, invoice.contactId)).limit(1)
      : [];
    const items = await db
      .select()
      .from(schema.invoiceLineItems)
      .where(eq(schema.invoiceLineItems.invoiceId, id))
      .orderBy(asc(schema.invoiceLineItems.sortOrder));
    const dueInDays =
      invoice.issueDate && invoice.dueDate
        ? Math.max(0, Math.round((new Date(invoice.dueDate).getTime() - new Date(invoice.issueDate).getTime()) / 86_400_000))
        : null;
    return {
      sourceNumber: invoice.invoiceNumber,
      contact: contact ?? null,
      buyerContactPerson: invoice.buyerContactPerson,
      documentType: invoice.documentType,
      currency: invoice.currency,
      bankAccountId: invoice.bankAccountId,
      dueInDays,
      paymentMethod: invoice.paymentMethod,
      paymentMethodLabel: invoice.paymentMethodLabel,
      paymentInstructions: invoice.paymentInstructions,
      constantSymbol: invoice.constantSymbol,
      specificSymbol: invoice.specificSymbol,
      orderNumber: invoice.orderNumber,
      issuePlace: invoice.issuePlace,
      issuedByName: invoice.issuedByName,
      customFields: invoice.customFields,
      noteAbove: invoice.noteAbove,
      noteBelow: invoice.noteBelow,
      language: invoice.language,
      reverseCharge: invoice.reverseCharge,
      reverseChargeCode: invoice.reverseChargeCode,
      encAmounts: invoice.encAmounts,
      items: items.map((item) => ({
        encAmounts: item.encAmounts,
        description: item.description,
        quantity: Number(item.quantity),
        unit: item.unit,
        code: item.code,
        discountPercent: Number(item.discountPercent),
        unitPrice: Number(item.unitPrice),
        vatRate: item.vatRate == null ? null : Number(item.vatRate),
      })),
    };
  }

  /**
   * "Podle poslední faktury": the most recently created document (credit
   * notes left out, they only make sense against their invoice) as a
   * starting point, exactly like duplicateTemplate. Nothing is written.
   */
  async latestDuplicateTemplate(db: TenantDb) {
    const [latest] = await db
      .select({ id: schema.invoices.id })
      .from(schema.invoices)
      .where(ne(schema.invoices.documentType, "credit_note"))
      .orderBy(desc(schema.invoices.createdAt))
      .limit(1);
    if (!latest) throw new NotFoundException("No invoice yet");
    return this.duplicateTemplate(db, latest.id);
  }

  findOne(db: TenantDb, id: string) {
    return db.select().from(schema.invoices).where(eq(schema.invoices.id, id)).limit(1);
  }

  /**
   * The contract the AI microservice depends on (blueprint §6 step 8, §9).
   * Always creates `status = 'pending_review'`; never allocates an invoice
   * number; never auto-finalizes. `tenantId` is passed explicitly (rather
   * than trusted implicitly) so callers can't accidentally rely on it
   * matching `db`'s bound tenant context without saying so — RLS's
   * `WITH CHECK` policy will reject the insert outright if it doesn't.
   */
  async createDraft(db: TenantDb, tenantId: string, dto: CreateInvoiceDraftDto) {
    // TODO: resolve/create the `contacts` row from
    // dto.extracted_data.counterparty_name_raw /
    // dto.extracted_data.counterparty_ico via @faktur/cz-compliance's ARES
    // client (blueprint §6 step 7) instead of leaving contactId null.
    const extracted = dto.extracted_data;
    const [invoice] = await db
      .insert(schema.invoices)
      .values({
        tenantId,
        contactId: null,
        currency: extracted.currency ?? (await tenantHomeCurrency(db, tenantId)),
        ...aiDraftDocumentFields(await this.aiDraftTenant(db, tenantId), new Date().toISOString().slice(0, 10), {
          country: extracted.counterparty_country ?? dto.ares_enrichment?.matched_country,
          vatId: extracted.counterparty_vat_id ?? dto.ares_enrichment?.matched_vat_id,
          mentioned: extracted.reverse_charge_mentioned,
        }),
        status: "pending_review",
        source: toInvoiceSource(dto.source),
        aiConfidenceScore: dto.ai_confidence_score.toString(),
        // due_date_hint is free text ("do 14 dnů"), not a parsable date —
        // deliberately left unset; the reviewer sets a real due_date during
        // human review (blueprint §6 step 6/9).
        dueDate: null,
        needsAttention: dto.needs_attention,
        rawAiPayload: {
          rawTranscript: dto.raw_transcript,
          extractedData: dto.extracted_data,
          aresEnrichment: dto.ares_enrichment ?? null,
        },
      })
      .returning();

    if (dto.extracted_data.line_items.length > 0) {
      await db.insert(schema.invoiceLineItems).values(
        dto.extracted_data.line_items.map((item, index) => ({
          tenantId,
          invoiceId: invoice.id,
          description: item.description,
          quantity: item.quantity.toString(),
          unitPrice: item.unit_price.toString(),
          vatRate: item.vat_rate != null ? item.vat_rate.toString() : null,
          sortOrder: index,
        })),
      );
    }

    const customer = await nameForNotice(db, tenantId, dto.extracted_data.counterparty_name_raw);
    this.ping(invoice, "draft_ready", (l) => draftNotice(l, "review", customer));
    return invoice;
  }

  /**
   * An incoming PayPal payment with no invoice to pay becomes a draft for
   * review (bank-reconciliation.service.ts): the payer as the customer (an
   * existing contact with the same e-mail, or a new one), one line for the
   * amount, and the payment already recorded, so issuing it makes it paid
   * at once. Never numbered or issued here: a member reviews and issues it.
   */
  async createPaymentDraft(
    db: TenantDb,
    tenantId: string,
    payment: {
      amount: number;
      currency: string;
      paidAt: Date;
      payerName: string | null;
      payerEmail: string | null;
      payerCountry: string | null;
      description: string | null;
      fee: number | null;
      net: { amount: number; currency: string } | null;
      note: string;
      /** A bank rule chose the customer: bill this contact, no payer lookup. */
      contactId?: string | null;
      /** Where the money came from; it sets the draft's payment method. */
      provider?: "PayPal" | "Stripe" | "Banka";
      /** Kept when issued, instead of one made from the number. */
      variableSymbol?: string | null;
      constantSymbol?: string | null;
      specificSymbol?: string | null;
    },
  ) {
    const email = payment.payerEmail?.trim().toLowerCase() || null;
    let contactId: string | null = payment.contactId ?? null;
    if (!contactId && email) {
      const [existing] = await db
        .select({ id: schema.contacts.id })
        .from(schema.contacts)
        .where(sql`lower(${schema.contacts.email}) = ${email}`)
        .limit(1);
      contactId = existing?.id ?? null;
    }
    if (!contactId && (payment.payerName || email)) {
      const [created] = await db
        .insert(schema.contacts)
        .values({
          tenantId,
          legalName: (payment.payerName || email)!.slice(0, 200),
          email,
          addressCountry: /^[A-Z]{2}$/.test(payment.payerCountry ?? "") ? payment.payerCountry! : "CZ",
        })
        .returning({ id: schema.contacts.id });
      contactId = created?.id ?? null;
    }

    const [tenant] = await db
      .select({ country: schema.tenants.country, invoiceFormPrefs: schema.tenants.invoiceFormPrefs })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, tenantId));
    const home = tenantHomeCurrencyOf(tenant);
    const currency = payment.currency.toUpperCase();
    const [invoice] = await db
      .insert(schema.invoices)
      .values({
        tenantId,
        contactId,
        currency,
        status: "pending_review",
        source: "manual",
        issueDate: payment.paidAt,
        taxableSupplyDate: payment.paidAt,
        dueDate: payment.paidAt,
        ...paymentDraftMethod(payment.provider ?? "PayPal"),
        variableSymbol: payment.variableSymbol ?? null,
        constantSymbol: payment.constantSymbol ?? null,
        specificSymbol: payment.specificSymbol ?? null,
        amountPaid: round2(payment.amount).toFixed(2),
        paymentFees: payment.fee && payment.fee > 0 ? round2(payment.fee).toFixed(2) : "0",
        receivedCzk:
          payment.net && payment.net.currency.toUpperCase() === home && currency !== home ? round2(payment.net.amount).toFixed(2) : null,
        internalNote: payment.note,
        needsAttention: !contactId,
      })
      .returning();
    await db.insert(schema.invoiceLineItems).values({
      tenantId,
      invoiceId: invoice.id,
      description: (
        (paymentDraftDescriptionAlwaysOf(tenant?.invoiceFormPrefs) ? null : payment.description) ||
        paymentDraftDescriptionOf(tenant?.invoiceFormPrefs) ||
        PAYMENT_DRAFT_PLACEHOLDER
      ).slice(0, 500),
      quantity: "1",
      unitPrice: round2(payment.amount).toFixed(2),
      vatRate: null,
      sortOrder: 0,
    });
    const payer = await nameForNotice(db, tenantId, payment.payerName);
    this.ping(invoice, "draft_ready", (l) => draftNotice(l, "paypal", payer));
    return invoice;
  }

  /**
   * `POST /api/v1/invoices/voice-drafts`: a voice note recorded in the
   * dashboard (usually offline, sent once the connection is back) becomes a
   * `pending_review` draft, like a Telegram or WhatsApp voice note. The
   * ai-service transcribes it; the text goes through the same extraction as
   * the form's AI fill-in, on the company's own AI mode and limits. Never
   * numbered or issued here: the member reviews and issues it by hand.
   *
   * With an Idempotency-Key the whole run, transcription included, happens
   * once; a retry gets the draft the first request created.
   */
  async createVoiceDraft(
    db: TenantDb,
    tenantId: string,
    audio: { buffer: Buffer; mimeType: string; language: string | null },
    idempotencyKey: string | null,
  ) {
    return withIdempotencyKey(
      db,
      tenantId,
      idempotencyKey,
      "voice_draft",
      async () => {
        if (!this.ai) throw new UnprocessableEntityException({ error: "voice_unavailable" });
        const transcript = await transcribeVoiceNote(audio.buffer, audio.mimeType, audio.language);
        const { suggestion, contact } = await this.ai.suggestInvoice(db, tenantId, transcript);
        return this.insertVoiceDraft(db, tenantId, transcript, suggestion, contact?.id ?? null);
      },
      (invoice) => invoice.id,
      (id) =>
        this.requireInvoice(db, id).catch((error: unknown) => {
          if (error instanceof NotFoundException) throw new ConflictException({ error: "idempotent_resource_deleted" });
          throw error;
        }),
    );
  }

  /** The tenant fields an AI draft's language and reverse charge depend on. */
  private async aiDraftTenant(db: TenantDb, tenantId: string) {
    const [tenant] = await db
      .select({ country: schema.tenants.country, defaultLocale: schema.tenants.defaultLocale, vatStatus: schema.tenants.vatStatus })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, tenantId));
    return tenant ?? {};
  }

  private async insertVoiceDraft(
    db: TenantDb,
    tenantId: string,
    transcript: string,
    suggestion: InvoiceSuggestion,
    contactId: string | null,
  ) {
    const items = suggestion.items.filter((item) => Number.isFinite(item.quantity) && Number.isFinite(item.unit_price));
    const [invoice] = await db
      .insert(schema.invoices)
      .values({
        tenantId,
        contactId,
        currency: suggestion.currency,
        ...aiDraftDocumentFields(await this.aiDraftTenant(db, tenantId), new Date().toISOString().slice(0, 10), {
          country: suggestion.customer.country,
          vatId: suggestion.customer.vat_id,
          mentioned: suggestion.reverse_charge,
        }),
        status: "pending_review",
        source: "ai_voice",
        issueDate: new Date(),
        // A customer the model could not match to a saved contact, or no items: the reviewer has to look.
        needsAttention: !contactId || items.length === 0,
        // What was said, for the reviewer; internal notes never reach the PDF.
        internalNote: transcript,
        rawAiPayload: { rawTranscript: transcript, suggestion },
      })
      .returning();
    if (items.length > 0) {
      await db.insert(schema.invoiceLineItems).values(
        items.map((item, index) => ({
          tenantId,
          invoiceId: invoice.id,
          description: item.description,
          quantity: item.quantity.toString(),
          unitPrice: item.unit_price.toString(),
          vatRate: item.vat_rate != null ? item.vat_rate.toString() : null,
          sortOrder: index,
        })),
      );
    }
    const customer = await nameForNotice(db, tenantId, suggestion.customer.name);
    this.ping(invoice, "draft_ready", (l) => draftNotice(l, "review", customer));
    return invoice;
  }

  /**
   * `POST /api/v1/invoices/:id/send` — loads the invoice + its contact
   * through the normal RLS-scoped `db` (never the public
   * `get_public_invoice_view` SECURITY DEFINER function, which exists only
   * for the no-auth client-portal view), emails it via
   * `EmailService.sendInvoiceEmail`, then stamps `sent_at`.
   */
  /**
   * `files`: what the browser made or decrypted for this one e-mail – a sealed
   * invoice's PDF/ISDOC and decrypted attachments. They are delivered straight
   * away and never written to the outbox or a log.
   */
  async sendInvoice(db: TenantDb, id: string, tenantId?: string, userId?: string, files?: SealedDocumentFiles) {
    const [invoice] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, id)).limit(1);
    if (!invoice) {
      throw new NotFoundException(`Invoice ${id} not found`);
    }

    if (!invoice.contactId) {
      throw new BadRequestException("Invoice has no contact to send it to");
    }

    const [contact] = await db
      .select()
      .from(schema.contacts)
      .where(eq(schema.contacts.id, invoice.contactId))
      .limit(1);

    if (!contact?.email) {
      throw new BadRequestException("This invoice's contact has no email address on file");
    }
    // The user encrypted this contact's e-mail (Důvěrný režim): the server
    // cannot address it. The browser sends from the user's own mail instead.
    if (emailIsSealed(contact)) throw new ConflictException("contact_email_sealed");

    const lineItems = await db
      .select()
      .from(schema.invoiceLineItems)
      .where(eq(schema.invoiceLineItems.invoiceId, id));
    const documents = !!(files?.pdf || files?.isdoc);
    const extra = files?.extra ?? [];
    if (documents) {
      // Only for what the server cannot render itself: a plain invoice's files are its own.
      if (!documentIsSealed(invoice, lineItems, contact)) throw new BadRequestException("not_confidential");
      if (!invoice.invoiceNumber) throw new BadRequestException("invoice_not_issued");
    }

    // Already in the customer's hands and edited since ("Přesto upravit"):
    // the email says it is a corrected copy that replaces the earlier one.
    const corrected = invoice.sentAt ? await this.editedSince(db, id, invoice.sentAt) : false;

    // Důvěrný režim: the server cannot render the PDF of an encrypted document.
    // Instead of failing, the e-mail goes out with the link and the PDF waits
    // for a member's browser, or the whole e-mail waits (vault/vault-email.ts).
    const sealed = documentIsSealed(invoice, lineItems, contact);
    // With the browser's own PDF/ISDOC nothing has to wait, whatever the mode.
    const plan = sealed && !documents ? sealedSendPlan(await this.vaultEmailMode(db), await this.attachesPdf(db, invoice.tenantId)) : null;

    await assertCanSendEmail(db, invoice.tenantId);
    // Files decrypted in the browser can't wait in a queue: the server must not keep them.
    // In the "wait" mode the browser sends the PDF along, so this is only a request without it.
    if (extra.length && plan && !plan.sendNow) throw new ConflictException("pass_files_waiting");
    if (plan?.queue) await this.queueForBrowser(db, invoice, contact.email, plan.queue, corrected, userId);
    if (plan && !plan.sendNow) {
      await this.log(db, invoice, "send_waiting_pdf", [{ field: "email", from: null, to: contact.email }]);
      return { ...invoice, vaultEmail: "waiting" as const };
    }
    const params = await this.invoiceEmailParams(db, invoice, contact, lineItems, tenantId, corrected, { sealed });
    // Collapses a double-click into one e-mail; a deliberate resend a minute later still goes out.
    const queue = { tenantId: invoice.tenantId, db, userId, idempotencyKey: `invoice:${invoice.id}:${Math.floor(Date.now() / 60_000)}` };
    if (files) {
      const base = invoiceFileBase(invoice);
      const own: EmailAttachment[] = [];
      if (files.pdf) own.push({ filename: `${base}.pdf`, content: files.pdf, contentType: "application/pdf" });
      if (files.isdoc) own.push({ filename: `${base}.isdoc`, content: files.isdoc, contentType: "application/xml" });
      const attachments = [...own, ...(params.custom?.attachments ?? []), ...extra];
      // Straight from memory to the provider: the outbox records the send without the files.
      await this.emailService.sendNow(buildInvoiceEmail({ ...params, custom: { ...params.custom, attachments } }), queue);
    } else {
      await this.emailService.sendInvoiceEmail(params, queue);
    }
    await recordEmailSent(db, invoice.tenantId, "invoice", contact.email);

    const [updated] = await db
      .update(schema.invoices)
      .set({ sentAt: new Date(), updatedAt: new Date() })
      .where(eq(schema.invoices.id, id))
      .returning();

    this.ping(updated, "invoice_sent", `Faktura ${updated.invoiceNumber ?? ""} odeslána`, `Komu: ${contact.email}`);
    await this.log(db, updated, corrected ? "sent_corrected" : "sent", [{ field: "email", from: null, to: contact.email }]);
    return plan?.queue ? { ...updated, vaultEmail: "pdf_follows" as const } : updated;
  }

  /** What the invoice e-mail says; `sealed` leaves out the files the server cannot make (PDF, ISDOC). */
  private async invoiceEmailParams(
    db: TenantDb,
    invoice: InvoiceRow,
    contact: typeof schema.contacts.$inferSelect,
    lineItems: (typeof schema.invoiceLineItems.$inferSelect)[],
    tenantId: string | undefined,
    corrected: boolean,
    opts: { sealed: boolean },
  ): Promise<SendInvoiceEmailParams> {
    const total = computeInvoiceTotal(lineItems, { reverseCharge: invoice.reverseCharge });
    // Sealed amounts: number, due date and link only; the amount and its QR are on the page.
    const sealedAmounts = amountsSealed(invoice);
    return {
      corrected,
      to: contact.email ?? "",
      invoiceNumber: invoice.invoiceNumber ?? invoice.id,
      // Once something is paid the e-mail asks for the rest, like the PDF's "Zbývá uhradit".
      amount: sealedAmounts
        ? null
        : formatInvoiceAmount(Number(invoice.amountPaid ?? 0) > 0 ? amountLeftToPay(total, invoice.amountPaid) : total, invoice.currency),
      dueDate: invoice.dueDate,
      variableSymbol: invoice.documentType === "credit_note" ? null : invoice.variableSymbol,
      paymentQr: tenantId && !sealedAmounts ? await this.paymentQrFor(db, tenantId, invoice.id) : null,
      ...(await this.emailLinks(db, invoice, contact)),
      language: invoice.language,
      documentType: invoice.documentType,
      credit: await this.emailCredit(db, invoice.tenantId, invoice.language),
      ...(tenantId ? { custom: await this.emailCustomization(db, tenantId, invoice, contact, "invoice", opts) } : {}),
    };
  }

  /**
   * The payment QR for the e-mail, built from the same data as the PDF's.
   * Best effort: a reminder or invoice e-mail never fails over its QR.
   */
  async paymentQrFor(db: TenantDb, tenantId: string, invoiceId: string): Promise<Buffer | null> {
    try {
      const { invoice, contact, tenant, lineItems } = await this.loadIssuedInvoiceForDocument(db, tenantId, invoiceId);
      if (!isRemindableDocument(invoice.documentType)) return null;
      return await this.invoicePdfService.paymentQr(invoice, contact, tenant, computeVatBreakdown(lineItems, { reverseCharge: invoice.reverseCharge, taxRounding: documentTaxRounding(tenantTaxCountry(tenant), invoice.currency) }));
    } catch {
      return null;
    }
  }

  private async vaultEmailMode(db: TenantDb): Promise<string | null> {
    const [vault] = await db.select({ mode: schema.tenantVaults.emailMode }).from(schema.tenantVaults).limit(1);
    return vault?.mode ?? null;
  }

  private async attachesPdf(db: TenantDb, tenantId: string): Promise<boolean> {
    const [tenant] = await db.select({ emailPrefs: schema.tenants.emailPrefs }).from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
    return emailPrefsOf(tenant?.emailPrefs).attachPdf;
  }

  /** One waiting e-mail per document: a second send while one waits keeps the first. */
  private async queueForBrowser(db: TenantDb, invoice: InvoiceRow, recipient: string, kind: "invoice" | "invoice_pdf", corrected: boolean, userId?: string) {
    await db
      .insert(schema.vaultEmailQueue)
      .values({ tenantId: invoice.tenantId, invoiceId: invoice.id, kind, recipient, corrected, createdBy: userId ?? null })
      .onConflictDoNothing();
  }

  /**
   * Sends a waiting e-mail of an encrypted document with the PDF a member's
   * browser rendered (`POST v1/vault/invoices/emails/:id/send`). It goes
   * straight to Resend: it is not stored, queued or logged.
   */
  async sendQueuedWithPdf(db: TenantDb, tenantId: string, userId: string, queueId: string, pdf: Buffer) {
    const [row] = await db
      .select()
      .from(schema.vaultEmailQueue)
      .where(and(eq(schema.vaultEmailQueue.id, queueId), eq(schema.vaultEmailQueue.status, "waiting")))
      .limit(1);
    if (!row) throw new NotFoundException("vault_email_not_found");
    const [invoice] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, row.invoiceId)).limit(1);
    if (!invoice?.contactId || !invoice.invoiceNumber) throw new NotFoundException("vault_email_not_found");
    const [contact] = await db.select().from(schema.contacts).where(eq(schema.contacts.id, invoice.contactId)).limit(1);
    if (!contact) throw new NotFoundException("vault_email_not_found");
    const lineItems = await db.select().from(schema.invoiceLineItems).where(eq(schema.invoiceLineItems.invoiceId, invoice.id));

    await assertCanSendEmail(db, tenantId);
    const followUp = row.kind === "invoice_pdf";
    const params = await this.invoiceEmailParams(db, invoice, { ...contact, email: row.recipient }, lineItems, tenantId, row.corrected, { sealed: true });
    const file: EmailAttachment = { filename: `${invoiceFileBase(invoice)}.pdf`, content: pdf, contentType: "application/pdf" };
    // The follow-up carries only the PDF; the full e-mail carries what the server-sent one would have.
    const rest = followUp ? [] : (params.custom?.attachments ?? []);
    const email = buildInvoiceEmail({ ...params, custom: { ...params.custom, attachments: [file, ...rest] } }, { pdfFollowUp: followUp });
    await this.emailService.sendNow(email, { tenantId, db, userId, idempotencyKey: `vault-email:${row.id}` });
    await recordEmailSent(db, tenantId, "invoice", row.recipient);
    await db
      .update(schema.vaultEmailQueue)
      .set({ status: "sent", doneAt: new Date(), doneBy: userId })
      .where(eq(schema.vaultEmailQueue.id, row.id));
    if (followUp) return { sent: true };
    const [updated] = await db
      .update(schema.invoices)
      .set({ sentAt: new Date(), updatedAt: new Date() })
      .where(eq(schema.invoices.id, invoice.id))
      .returning();
    this.ping(updated, "invoice_sent", `Faktura ${updated.invoiceNumber ?? ""} odeslána`, `Komu: ${row.recipient}`);
    await this.log(db, updated, row.corrected ? "sent_corrected" : "sent", [{ field: "email", from: null, to: row.recipient }]);
    return { sent: true };
  }

  private async emailLinks(db: TenantDb, invoice: typeof schema.invoices.$inferSelect, contact: typeof schema.contacts.$inferSelect) {
    const links = await this.publicLinks(db, invoice, contact);
    return { publicLink: links.public, clientPortalLink: links.portal };
  }

  /** The "Vystaveno v Billantě" line for the company's e-mails (brand-credit.ts). */
  private async emailCredit(db: TenantDb, tenantId: string, language?: string | null) {
    const [tenant] = await db.select(BRAND_CREDIT_TENANT_FIELDS).from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
    return tenant ? brandCreditFor(tenant, creditLangOf(language), "email") : null;
  }

  /** Whether the issued invoice was edited in place after `since` (its last send). */
  async editedSince(db: TenantDb, id: string, since: Date) {
    const [row] = await db
      .select({ id: schema.auditLog.id })
      .from(schema.auditLog)
      .where(
        and(
          eq(schema.auditLog.entityType, "invoice"),
          eq(schema.auditLog.entityId, id),
          eq(schema.auditLog.action, "edited_issued"),
          gt(schema.auditLog.createdAt, since),
        ),
      )
      .limit(1);
    return Boolean(row);
  }

  /**
   * "Poslat upomínku" from the invoice detail: the same email the daily sweep
   * sends, on demand. Counts towards `reminder_count` and restarts the
   * sweep's cooldown, so the customer doesn't get a second one tomorrow.
   */
  async sendReminder(db: TenantDb, id: string, tenantId?: string) {
    const [invoice] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, id)).limit(1);
    if (!invoice) throw new NotFoundException(`Invoice ${id} not found`);
    if (invoice.status !== "issued") throw new BadRequestException("Only an issued, unpaid invoice can be reminded");
    // A quote is an offer and a credit note gives money back: neither is chased for payment.
    if (!isRemindableDocument(invoice.documentType)) throw new BadRequestException("not_remindable");
    const [contact] = invoice.contactId
      ? await db.select().from(schema.contacts).where(eq(schema.contacts.id, invoice.contactId)).limit(1)
      : [];
    if (!contact?.email) throw new BadRequestException("This invoice's contact has no email address on file");

    const lineItems = await db.select().from(schema.invoiceLineItems).where(eq(schema.invoiceLineItems.invoiceId, id));
    // After a partial payment the reminder asks only for what is left.
    const left = amountLeftToPay(computeInvoiceTotal(lineItems, { reverseCharge: invoice.reverseCharge }), invoice.amountPaid);
    const sealedAmounts = amountsSealed(invoice);
    await assertCanSendEmail(db, invoice.tenantId);
    await this.emailService.sendPaymentReminderEmail(
      {
        to: contact.email,
        invoiceNumber: invoice.invoiceNumber ?? invoice.id,
        amount: sealedAmounts ? null : formatInvoiceAmount(left, invoice.currency),
        dueDate: invoice.dueDate,
        // Works for an encrypted document too: none of this is its text.
        variableSymbol: invoice.variableSymbol,
        paymentQr: tenantId && !sealedAmounts ? await this.paymentQrFor(db, tenantId, invoice.id) : null,
        ...(await this.emailLinks(db, invoice, contact)),
        reminderCount: invoice.reminderCount + 1,
        language: invoice.language,
        documentType: invoice.documentType,
        credit: await this.emailCredit(db, invoice.tenantId, invoice.language),
        ...(tenantId ? { custom: await this.emailCustomization(db, tenantId, invoice, contact, "reminder") } : {}),
      },
      { tenantId: invoice.tenantId, db, idempotencyKey: `reminder:${invoice.id}:${invoice.reminderCount + 1}` },
    );
    await recordEmailSent(db, invoice.tenantId, "reminder", contact.email);
    const [updated] = await db
      .update(schema.invoices)
      .set({ reminderCount: sql`${schema.invoices.reminderCount} + 1`, lastReminderSentAt: new Date(), updatedAt: new Date() })
      .where(eq(schema.invoices.id, id))
      .returning();
    this.ping(updated, "reminder_sent", `Upomínka č. ${updated.reminderCount} k faktuře ${updated.invoiceNumber ?? ""}`, `Komu: ${contact.email}`);
    await this.log(db, updated, "reminder_sent", [{ field: "email", from: null, to: contact.email }]);
    return updated;
  }

  /**
   * Marks an invoice paid as a side effect of automated or manual bank-
   * statement reconciliation (`BankReconciliationService`, both its
   * auto-match path and the manual `.../match` override). Only transitions
   * `status = 'issued' -> 'paid'` — the `WHERE` clause guards the status,
   * not just a blind `UPDATE ... SET status = 'paid'` — so calling this
   * twice for the same invoice (e.g. a re-run import, or a race between
   * auto-match and a manual override) is a no-op the second time rather
   * than silently re-stamping `updatedAt`, and an invoice that was
   * meanwhile cancelled can't be resurrected into "paid" by a late-arriving
   * bank transaction. `tenantId` is required explicitly (not inferred from
   * `db`'s bound context) for the same reason `createDraft` takes it
   * explicitly — RLS's `WITH CHECK`/`USING` still enforces it either way,
   * but requiring it here makes the caller's intent explicit at the call
   * site. Returns `null` (not a thrown error) when no row transitioned, so
   * callers can decide for themselves whether that's worth surfacing.
   *
   * `received.paidAt` is the bank's booking day, which becomes `paid_at`.
   * A payment in the invoice's currency that is less than what is still
   * due (only possible through the manual match; auto-match leaves partial
   * payments unmatched) is added to `amount_paid` and the invoice stays
   * issued, like a partial payment entered by hand in `markPaid`.
   */
  async markPaidFromReconciliation(
    db: TenantDb,
    invoiceId: string,
    tenantId: string,
    received?: {
      amount: number;
      currency: string;
      fee?: number;
      paidAt?: Date;
      /** What PayPal credited after converting the payment, when it did. */
      net?: { amount: number; currency: string } | null;
      /** A line for the internal note (payment-note.ts). */
      note?: string | null;
    },
  ) {
    // A home-currency credit settling a foreign-currency invoice is the real
    // proceeds after the bank's conversion; keep it for the margin / exchange
    // difference. `receivedCzk` holds it in the home currency (EUR for SK).
    const [current] = await db
      .select({
        currency: schema.invoices.currency,
        paymentFees: schema.invoices.paymentFees,
        amountPaid: schema.invoices.amountPaid,
        reverseCharge: schema.invoices.reverseCharge,
        internalNote: schema.invoices.internalNote,
        encAmounts: schema.invoices.encAmounts,
        country: schema.tenants.country,
      })
      .from(schema.invoices)
      .innerJoin(schema.tenants, eq(schema.tenants.id, schema.invoices.tenantId))
      .where(eq(schema.invoices.id, invoiceId));
    // Sealed amounts: only a person confirms such a match (auto-match leaves it for review), and it
    // only marks the document paid. No paid sum, fee or note with the amount is stored in plain.
    if (amountsSealed(current)) {
      const [paid] = await db
        .update(schema.invoices)
        .set({ status: "paid", paidAt: received?.paidAt ?? new Date(), sealedPaymentState: null, cardAmount: null, updatedAt: new Date() })
        .where(and(eq(schema.invoices.id, invoiceId), eq(schema.invoices.tenantId, tenantId), eq(schema.invoices.status, "issued")))
        .returning();
      if (paid) await this.log(db, paid, "paid_from_bank");
      return paid ?? null;
    }
    const home = tenantHomeCurrencyOf(current);
    // PayPal's own conversion counts the same way as the bank's.
    const net = received?.net && received.net.currency.toUpperCase() === home && received.net.amount > 0 ? received.net.amount : null;
    const receivedCzk =
      received && current && current.currency !== home && (net !== null || (received.currency.toUpperCase() === home && received.amount > 0))
        ? { receivedCzk: round2(net ?? received.amount).toFixed(2) }
        : {};
    const note = received?.note ? { internalNote: appendNoteLine(current?.internalNote, received.note) } : {};
    // Fee the payment provider kept (PayPal), booked like a manual "net received" entry.
    const fee =
      received?.fee && received.fee > 0 && current && received.currency.toUpperCase() === current.currency
        ? { paymentFees: round2(Number(current.paymentFees) + received.fee).toFixed(2) }
        : {};

    const lineItems = await db.select().from(schema.invoiceLineItems).where(eq(schema.invoiceLineItems.invoiceId, invoiceId));
    const total = round2(computeInvoiceTotal(lineItems, { reverseCharge: current?.reverseCharge ?? false }));
    const sameCurrency = Boolean(received && current && received.currency.toUpperCase() === current.currency);
    const paidSoFar = sameCurrency ? round2(Number(current!.amountPaid) + received!.amount) : total;
    if (sameCurrency && paidSoFar < total - 0.005) {
      const [partial] = await db
        .update(schema.invoices)
        .set({ amountPaid: paidSoFar.toFixed(2), ...fee, ...note, updatedAt: new Date() })
        .where(
          and(
            eq(schema.invoices.id, invoiceId),
            eq(schema.invoices.tenantId, tenantId),
            eq(schema.invoices.status, "issued"),
          ),
        )
        .returning();
      if (partial) {
        await this.log(db, partial, "partial_payment", [
          { field: "amountPaid", from: Number(current!.amountPaid), to: paidSoFar },
        ]);
      }
      return partial ?? null;
    }

    const [updated] = await db
      .update(schema.invoices)
      .set({
        status: "paid",
        paidAt: received?.paidAt ?? new Date(),
        amountPaid: total.toFixed(2),
        ...receivedCzk,
        ...fee,
        ...note,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(schema.invoices.id, invoiceId),
          eq(schema.invoices.tenantId, tenantId),
          eq(schema.invoices.status, "issued"),
        ),
      )
      .returning();

    if (updated) {
      this.ping(updated, "invoice_paid", `Faktura ${updated.invoiceNumber ?? ""} je zaplacená`, "Platbu jsme spárovali z bankovního výpisu.");
      await this.log(db, updated, "paid_from_bank");
    }
    return updated ?? null;
  }

  /**
   * `POST /api/v1/invoices/:id/issue` — the legal moment of responsibility
   * transfer (blueprint §9): allocates the immutable sequential invoice
   * number, stamps the liability audit-trail columns, and flips
   * `status -> 'issued'`. All reads/writes below go through `db`
   * (`req.tenantDb`), which is already inside the single RLS-scoped
   * transaction `TenantContextMiddleware` opens for the whole request (see
   * its doc comment) — there is no separate `sql.begin()` needed here for
   * "one transaction per issuance": it's already the one this handler is
   * running in.
   *
   * Deliberately does NOT generate/store the PDF or ISDOC XML here — see
   * `generateInvoicePdf`/`generateInvoiceIsdoc` below and this module's
   * README-level note on the persist-vs-regenerate-on-demand decision:
   * both documents are fully re-derivable at any time from the columns this
   * method sets (`invoiceNumber`/`issueDate`/`dueDate`/`variableSymbol`)
   * plus the invoice's line items/contact/tenant, so persisting a rendered
   * copy would only be a cache — and an on-demand render from source data
   * can never drift out of sync with it the way a stored copy could after,
   * say, a bugfix to the PDF layout.
   *
   * Guards (each throws before any write happens):
   *   - invoice must exist (404) and already have a contact + at least one
   *     line item + a due date set (400) — issuing a legal document with no
   *     recipient, no content, or no payment deadline would be nonsensical,
   *     and `dueDate`/`contactId` are exactly the fields the blueprint's
   *     human-review step (§6 step 6/9) is responsible for filling in
   *     before an AI draft can ever reach this endpoint.
   *   - `status` must be `draft` or `pending_review` (400 otherwise) — an
   *     already-`issued`/`paid`/`cancelled` invoice can never be re-issued;
   *     CZ/SK law requires the sequential number to be assigned exactly
   *     once, permanently.
   */
  async issue(db: TenantDb, tenantId: string, invoiceId: string, userId: string) {
    const [invoice] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, invoiceId)).limit(1);
    if (!invoice) {
      throw new NotFoundException(`Invoice ${invoiceId} not found`);
    }

    if (!ISSUABLE_STATUSES.includes(invoice.status)) {
      throw new BadRequestException(
        `Invoice ${invoiceId} cannot be issued from status "${invoice.status}" – only ` +
          `${ISSUABLE_STATUSES.join("/")} invoices can be issued`,
      );
    }

    const noCustomer = customerRequiredError("issue", invoice.contactId);
    if (noCustomer) throw new BadRequestException(noCustomer);

    // The platform (Tebex) already invoices this supply on the creator's behalf;
    // a number of our own would be a second invoice for it (src/payout-imports/).
    // Payout drafts are created with source "import", so other drafts skip the lookup.
    if (invoice.source === "import") {
      const [selfBilled] = await db
        .select({ id: schema.payoutImportRows.id })
        .from(schema.payoutImportRows)
        .where(and(eq(schema.payoutImportRows.invoiceId, invoiceId), eq(schema.payoutImportRows.selfBilled, true)))
        .limit(1);
      if (selfBilled) throw new BadRequestException("self_billed_by_platform");
    }

    if (!invoice.dueDate && invoice.documentType !== "quote") {
      throw new BadRequestException("Invoice has no due date – set one before issuing");
    }
    const related = await this.checkRelated(db, invoice.documentType, invoice.relatedInvoiceId);

    const lineItems = await db
      .select()
      .from(schema.invoiceLineItems)
      .where(eq(schema.invoiceLineItems.invoiceId, invoiceId));
    if (lineItems.length === 0) {
      throw new BadRequestException("Invoice has no line items – add at least one before issuing");
    }

    const now = new Date();
    // The date the person chose on the form wins; numbering follows its year
    // (and month, for a pattern with {MM}) in the company's own number format.
    const issueDate = invoice.issueDate ?? now;
    // The supplier and buyer as they stand right now, kept with the document
    // so a later change of address or DIČ does not rewrite it (§29, §34–35 ZDPH).
    const { sellerSnapshot, buyerSnapshot, tenant, contact } = await this.captureParties(db, tenantId, invoice, now);

    // Foreign-currency documents carry their home-currency rate, so the PDF
    // and the VAT returns can convert them (§38 ZDPH, § 26 SK); which rate
    // follows the company's setting (exchange-rate-mode.ts). A failed lookup leaves it null;
    // the VAT export looks it up again later.
    const { exchangeRate, exchangeRateMode, exchangeRateDate } = await this.issueRate(db, tenantId, invoice, lineItems, issueDate);

    // A pack company's invoice must carry what its law requires (art. 226, 230).
    const refusal = issueRefusal(invoice, tenant, contact, lineItems, exchangeRate);
    if (refusal) throw refusal;

    // Counted before the number is taken: a refusal after it would leave a gap
    // in the series, because the request's transaction commits on a 403 too.
    if (countsAsDocument(invoice.documentType)) await countIssuedDocument(db, tenantId, now);
    const formats = await loadNumberFormats(db, tenantId);
    const { invoiceNumber } = await allocateInvoiceNumber(db, tenantId, invoice.documentType, new Date(issueDate), formats);
    const variableSymbol = invoice.variableSymbol ?? variableSymbolFor(invoice.documentType, invoiceNumber);
    // "Already paid" entered on the draft: in full → paid at issue, otherwise a partial payment.
    const total = round2(computeInvoiceTotal(lineItems, { reverseCharge: invoice.reverseCharge }));
    const prepaidInFull = invoice.documentType !== "quote" && total > 0 && Number(invoice.amountPaid) >= total - 0.005;
    const settledByProforma =
      prepaidInFull ||
      (invoice.documentType === "invoice" && related?.documentType === "proforma" && related.status === "paid");

    const [updated] = await db
      .update(schema.invoices)
      .set({
        invoiceNumber,
        variableSymbol,
        issueDate,
        sellerSnapshot,
        buyerSnapshot,
        status: settledByProforma ? "paid" : "issued",
        paidAt: settledByProforma ? (prepaidInFull ? issueDate : (related?.paidAt ?? now)) : null,
        amountPaid: settledByProforma ? total.toFixed(2) : invoice.documentType === "quote" ? "0" : invoice.amountPaid,
        issuedByUserId: userId,
        issuedAt: now,
        exchangeRate,
        exchangeRateMode,
        exchangeRateDate,
        // Only an AI-sourced draft has a meaningful "reviewed" moment
        // distinct from "issued" (blueprint §9) — a manual/api/recurring
        // invoice was never an unreviewed AI draft in the first place, so
        // leave this null for those rather than fabricating a value.
        aiDraftReviewedAt:
          isAiSource(invoice.source)
            ? (invoice.aiDraftReviewedAt ?? now)
            : invoice.aiDraftReviewedAt,
        updatedAt: now,
      })
      .where(eq(schema.invoices.id, invoiceId))
      .returning();

    await this.log(db, updated, "issued", [{ field: "invoiceNumber", from: null, to: updated.invoiceNumber }]);
    return updated;
  }

  /**
   * The home-currency rate a document gets at issue and how it was chosen:
   * a rate typed on the draft, or the official list valid on the taxable
   * supply date (issue date when there is none): ČNB, ECB for a Slovak
   * company, the home currency's own list (or an ECB cross rate) for a pack
   * company (home-rates.ts), stored under the mode of the list really used.
   * A typed rate that is the official one for that
   * day (the form's "Načíst kurz" button) is stored as such, with its list
   * day. The jednotný kurz never goes on a document (exchange-rate-mode.ts).
   * Nothing for documents in the home currency.
   */
  private async issueRate(
    db: TenantDb,
    tenantId: string,
    invoice: Pick<InvoiceRow, "currency" | "exchangeRate" | "taxableSupplyDate" | "reverseCharge" | "encAmounts">,
    lineItems: (typeof schema.invoiceLineItems.$inferSelect)[],
    issueDate: Date,
  ): Promise<{ exchangeRate: string | null; exchangeRateMode: StoredRateMode | null; exchangeRateDate: string | null }> {
    const [tenant] = await db
      .select({ invoiceFormPrefs: schema.tenants.invoiceFormPrefs, vatStatus: schema.tenants.vatStatus, country: schema.tenants.country })
      .from(schema.tenants)
      .where(eq(schema.tenants.id, tenantId))
      .limit(1);
    const home = tenantHomeCurrencyOf(tenant);
    if (invoice.currency.toUpperCase() === home) return { exchangeRate: null, exchangeRateMode: null, exchangeRateDate: null };
    const settings = exchangeRateSettingsOf(tenant?.invoiceFormPrefs);
    const day = new Date(invoice.taxableSupplyDate ?? issueDate);
    const official = await getHomeRateDay(home, invoice.currency, day);
    const manualRate = invoice.exchangeRate == null ? null : Number(invoice.exchangeRate);
    const { mode, source } = resolveRateMode({
      setting: settings.mode,
      vatStatus: tenant?.vatStatus ?? "non_payer",
      // Sealed amounts: the VAT is unknown here, so the conversion line is never left out for it.
      totalVat: amountsSealed(invoice) ? 1 : computeVatBreakdown(lineItems, { reverseCharge: invoice.reverseCharge }).totalVat,
      manualRate,
      manualIsOfficial: manualRate != null && isCnbRate(manualRate, official?.rate),
      home,
      official: official?.source ?? null,
    });
    if (source === "manual") return { exchangeRate: invoice.exchangeRate, exchangeRateMode: mode, exchangeRateDate: null };
    return { exchangeRate: official ? official.rate.toFixed(10) : null, exchangeRateMode: mode, exchangeRateDate: official?.date ?? null };
  }

  /**
   * Supplier (with the account the document is paid to) and buyer exactly as
   * they stand now, for the moment a document leaves the draft stage.
   */
  private async captureParties(
    db: TenantDb,
    tenantId: string,
    invoice: Pick<InvoiceRow, "contactId" | "bankAccountId" | "currency">,
    at: Date = new Date(),
    source: "issue" | "manual_refresh" = "issue",
  ) {
    const [tenant] = await db.select().from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
    const [contact] = invoice.contactId
      ? await db.select().from(schema.contacts).where(eq(schema.contacts.id, invoice.contactId)).limit(1)
      : [];
    return {
      sellerSnapshot: tenant ? sellerSnapshotOf(await resolveTenantForInvoice(db, tenant, invoice), at, source) : null,
      buyerSnapshot: contact ? buyerSnapshotOf(contact, at, source) : null,
      tenant,
      contact,
    };
  }

  /**
   * "Aktualizovat údaje dodavatele / odběratele": an explicit, logged choice
   * to replace an issued document's snapshot with the current details (e.g.
   * a typo in the DIČ at issue). Never happens on its own.
   */
  async refreshPartySnapshot(db: TenantDb, tenantId: string, id: string, party: "seller" | "buyer" | "both", reason?: string | null) {
    const invoice = await this.requireInvoice(db, id);
    if (ISSUABLE_STATUSES.includes(invoice.status)) {
      throw new BadRequestException("A draft always shows the current details");
    }
    if (invoice.status === "cancelled") throw new BadRequestException("A cancelled document cannot be edited");
    const fresh = await this.captureParties(db, tenantId, invoice, new Date(), "manual_refresh");
    const values: Partial<typeof schema.invoices.$inferInsert> = {};
    if (party !== "buyer") values.sellerSnapshot = fresh.sellerSnapshot;
    if (party !== "seller") values.buyerSnapshot = fresh.buyerSnapshot;
    const [updated] = await db
      .update(schema.invoices)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(schema.invoices.id, id))
      .returning();
    const changes = [
      ...(party !== "buyer" ? snapshotChanges("seller", invoice.sellerSnapshot, fresh.sellerSnapshot, SELLER_SNAPSHOT_KEYS) : []),
      ...(party !== "seller" ? snapshotChanges("buyer", invoice.buyerSnapshot, fresh.buyerSnapshot, BUYER_SNAPSHOT_KEYS) : []),
    ];
    await this.log(db, updated, "edited_issued", changes, reason?.trim() || "Aktualizace údajů podle současného stavu");
    return updated;
  }

  /**
   * Loads everything `buildIsdocInvoiceInput`/`InvoicePdfService.generate`
   * need for an already-issued invoice: the invoice itself, its contact,
   * the issuing tenant, and its line items. Shared by both
   * `generateInvoicePdf` and `generateInvoiceIsdoc` so the "not issued yet"/
   * "not found" guards live in exactly one place.
   */
  private async loadIssuedInvoiceForDocument(db: TenantDb, tenantId: string, invoiceId: string, allowDraft = false) {
    const [invoice] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, invoiceId)).limit(1);
    if (!invoice) {
      throw new NotFoundException(`Invoice ${invoiceId} not found`);
    }

    const previewable = allowDraft && (invoice.status === "draft" || invoice.status === "pending_review");
    if (!invoice.invoiceNumber && !previewable) {
      throw new BadRequestException("Invoice has not been issued yet – no document to generate");
    }

    if (!invoice.contactId) {
      if (previewable) throw new BadRequestException("draft_missing_customer");
      // Should be unreachable in practice (issue() requires a contact
      // before allocating a number), but guarded rather than assumed —
      // this method reads from the DB fresh, not from issue()'s in-memory
      // state.
      throw new BadRequestException("Invoice has no contact on file");
    }

    const [contact] = await db
      .select()
      .from(schema.contacts)
      .where(eq(schema.contacts.id, invoice.contactId))
      .limit(1);
    if (!contact) {
      throw new NotFoundException(`Contact ${invoice.contactId} not found`);
    }

    const [tenant] = await db.select().from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
    if (!tenant) {
      throw new NotFoundException(`Tenant ${tenantId} not found`);
    }

    const lineItems = await db
      .select()
      .from(schema.invoiceLineItems)
      .where(eq(schema.invoiceLineItems.invoiceId, invoiceId));

    lineItems.sort((a, b) => a.sortOrder - b.sortOrder);
    const [related] = invoice.relatedInvoiceId
      ? await db
          .select({
            invoiceNumber: schema.invoices.invoiceNumber,
            documentType: schema.invoices.documentType,
            issueDate: schema.invoices.issueDate,
            status: schema.invoices.status,
          })
          .from(schema.invoices)
          .where(eq(schema.invoices.id, invoice.relatedInvoiceId))
          .limit(1)
      : [];

    // Payment details: the account chosen on the invoice / matching its currency.
    const payee = await resolveTenantForInvoice(db, tenant, invoice);
    // As on the document: the snapshot taken at issue, live data without one.
    const parties = documentParties(invoice, payee, contact);
    return { invoice, contact: parties.contact, tenant: parties.tenant, lineItems, related: related ?? null };
  }

  /**
   * `GET /api/v1/invoices/:id/pdf` — regenerates the invoice PDF on demand
   * from current source data (see the persist-vs-regenerate note on
   * `issue()` above) rather than reading back a previously stored file.
   */
  async generateInvoicePdf(db: TenantDb, tenantId: string, invoiceId: string): Promise<Buffer> {
    return (await this.generateInvoicePdfFile(db, tenantId, invoiceId)).content;
  }

  /** The PDF named by its invoice number, "faktura-2_11_2026.pdf", the same as in the email. */
  async generateInvoicePdfFile(db: TenantDb, tenantId: string, invoiceId: string): Promise<{ filename: string; content: Buffer }> {
    // A draft renders too, as a stamped preview (see InvoicePdfService.generate).
    const { invoice, contact, tenant, lineItems, related } = await this.loadIssuedInvoiceForDocument(
      db,
      tenantId,
      invoiceId,
      true,
    );
    // Sealed amounts: the browser draws it (invoicePdfModel); a server PDF would print zeros.
    assertAmountsReadable(invoice);
    const totals = computeVatBreakdown(lineItems, { reverseCharge: invoice.reverseCharge, taxRounding: documentTaxRounding(tenantTaxCountry(tenant), invoice.currency) });
    const content = await this.invoicePdfService.generate(invoice, contact, tenant, lineItems, totals, related);
    return { filename: `${invoiceFileBase(invoice)}.pdf`, content };
  }

  /**
   * `GET /api/v1/invoices/:id/isdoc` — same regenerate-on-demand approach
   * as `generateInvoicePdf`, via `@faktur/cz-compliance`'s `generateIsdocXml`.
   */
  async generateInvoiceIsdoc(db: TenantDb, tenantId: string, invoiceId: string): Promise<string> {
    const { invoice, contact, tenant, lineItems, related } = await this.loadIssuedInvoiceForDocument(
      db,
      tenantId,
      invoiceId,
    );
    // ISDOC is the Czech format with Czech tax fields; a company of another country has none.
    assertLegacyCountry(tenant);
    assertAmountsReadable(invoice);
    const totals = computeVatBreakdown(lineItems, { reverseCharge: invoice.reverseCharge });
    const input = buildIsdocInvoiceInput(invoice, contact, tenant, lineItems, totals);
    const deposit = proformaDeposit(invoice, related);
    return generateIsdocXml(deposit ? { ...input, totals: { ...input.totals, paidDepositsAmount: deposit } } : input);
  }

  /**
   * Důvěrný režim: what the browser needs to draw the PDF of a sealed
   * invoice itself. The notes and item texts stay envelopes; the browser
   * opens them with the vault key, which never comes here.
   */
  async invoicePdfModel(db: TenantDb, tenantId: string, invoiceId: string): Promise<{ filename: string; model: InvoicePdfModel }> {
    const { invoice, contact, tenant, lineItems, related } = await this.loadIssuedInvoiceForDocument(db, tenantId, invoiceId, true);
    const totals = computeVatBreakdown(lineItems, { reverseCharge: invoice.reverseCharge, taxRounding: documentTaxRounding(tenantTaxCountry(tenant), invoice.currency) });
    const model = await this.invoicePdfService.buildModel(invoice, contact, tenant, lineItems, totals, related);
    // The payments' envelopes, so the browser prints what was paid and asks only for the rest.
    if (model.sealedAmounts) model.sealedAmounts.payments = await this.sealedPaymentEnvelopes(db, invoice.id);
    return { filename: `${invoiceFileBase(invoice)}.pdf`, model };
  }

  /** The envelopes of a sealed document's payments, oldest first. */
  async sealedPaymentEnvelopes(db: TenantDb, invoiceId: string): Promise<string[]> {
    const p = schema.invoiceSealedPayments;
    const rows = await db.select({ encAmount: p.encAmount }).from(p).where(eq(p.invoiceId, invoiceId)).orderBy(asc(p.createdAt));
    return rows.map((r) => r.encAmount);
  }

  /** The ISDOC input with envelopes as they are, for the browser to finish (see `invoicePdfModel`). */
  async invoiceIsdocInput(
    db: TenantDb,
    tenantId: string,
    invoiceId: string,
  ): Promise<{ filename: string; input: IsdocInvoiceInput; sealedAmounts: SealedInputAmounts | null }> {
    const { invoice, contact, tenant, lineItems, related } = await this.loadIssuedInvoiceForDocument(db, tenantId, invoiceId);
    assertLegacyCountry(tenant);
    const totals = computeVatBreakdown(lineItems, { reverseCharge: invoice.reverseCharge });
    const input = buildIsdocInvoiceInputSealed(invoice, contact, tenant, lineItems, totals);
    const deposit = proformaDeposit(invoice, related);
    return {
      filename: `${invoiceFileBase(invoice)}.isdoc`,
      input: deposit ? { ...input, totals: { ...input.totals, paidDepositsAmount: deposit } } : input,
      sealedAmounts: sealedInputAmounts(invoice, lineItems, related),
    };
  }

  /**
   * UBL 2.1 / Peppol BIS Billing 3.0 XML of an issued invoice or credit note,
   * for the SK e-invoicing mandate (1 January 2027). Built from the same
   * input as the ISDOC export. A credit note becomes a UBL CreditNote that
   * points at the invoice it corrects. Proformas and quotes are not tax
   * documents, so they have no e-invoice.
   */
  async generateInvoiceUbl(db: TenantDb, tenantId: string, invoiceId: string): Promise<string> {
    const { input, options } = await this.ublInput(db, tenantId, invoiceId);
    return generateUblInvoiceXml(input, options);
  }

  /**
   * KSeF FA(3) XML of an issued invoice or credit note of a Polish company.
   * The company uploads it itself in the MF's Aplikacja Podatnika KSeF; we
   * never send it. `ksefNumber` is the corrected invoice's KSeF number for
   * a credit note, which only the company knows.
   */
  async generateInvoiceKsef(
    db: TenantDb,
    tenantId: string,
    invoiceId: string,
    ksefNumber?: string,
  ): Promise<{ filename: string; xml: string }> {
    const { invoice, contact, tenant, lineItems, related } = await this.loadIssuedInvoiceForDocument(db, tenantId, invoiceId);
    assertKsefDocument(tenant, invoice);
    assertAmountsReadable(invoice);
    const totals = computeVatBreakdown(lineItems, { reverseCharge: invoice.reverseCharge });
    const input = buildIsdocInvoiceInput(invoice, contact, tenant, lineItems, totals);
    const xml = generateKsefXml(input, ksefOptions(invoice, tenant, related, ksefNumber, new Date()));
    return { filename: `${invoiceFileBase(invoice)}.ksef.xml`, xml };
  }

  /** The UBL input with envelopes as they are, for the browser to finish (see `invoicePdfModel`). */
  async invoiceUblInput(
    db: TenantDb,
    tenantId: string,
    invoiceId: string,
  ): Promise<{ filename: string; input: IsdocInvoiceInput; options: UblOptions; sealedAmounts: SealedInputAmounts | null }> {
    const { invoice, input, options, lineItems, related } = await this.ublInput(db, tenantId, invoiceId, true);
    return { filename: `${invoiceFileBase(invoice)}.xml`, input, options, sealedAmounts: sealedInputAmounts(invoice, lineItems, related) };
  }

  private async ublInput(db: TenantDb, tenantId: string, invoiceId: string, keepSealed = false) {
    const { invoice, contact, tenant, lineItems, related } = await this.loadIssuedInvoiceForDocument(
      db,
      tenantId,
      invoiceId,
    );
    if (invoice.documentType !== "invoice" && invoice.documentType !== "credit_note") {
      throw new BadRequestException("ubl_invoice_only");
    }
    if (!keepSealed) assertAmountsReadable(invoice);
    const totals = computeVatBreakdown(lineItems, { reverseCharge: invoice.reverseCharge, taxRounding: documentTaxRounding(tenantTaxCountry(tenant), invoice.currency) });
    const input = (keepSealed ? buildIsdocInvoiceInputSealed : buildIsdocInvoiceInput)(invoice, contact, tenant, lineItems, totals);
    // An invoice's related document is the proforma it came from, which is
    // not a preceding invoice in the EN 16931 sense.
    const preceding =
      invoice.documentType === "credit_note" && related?.invoiceNumber
        ? { number: related.invoiceNumber, issueDate: related.issueDate?.toISOString().slice(0, 10) }
        : undefined;
    const options: UblOptions = {
      reverseCharge: invoice.reverseCharge,
      documentType: invoice.documentType,
      precedingInvoice: preceding,
      prepaidAmount: proformaDeposit(invoice, related) || undefined,
      paymentMethod: invoice.paymentMethod,
      paymentMethodLabel: invoice.paymentMethodLabel,
      // The buyer's own Peppol address wins over the one its IDs give: a
      // company may receive under another scheme (e.g. its VAT number).
      endpoints: { customer: parsePeppolParticipantId(contact?.taxIds?.peppol) },
      // Art. 230: the VAT also in the home currency (BT-6 / BT-111), the same
      // figure the PDF prints, so the XML is a complete tax document on its own.
      taxCurrency: vatAccountingCurrency(input),
      // A Finnish invoice is paid against its viitenumero / RF reference (BT-83), the one on the PDF.
      paymentReference:
        finnishReferenceFor(tenantTaxCountry(tenant), countryPrefsOf(tenant.countryPrefs), {
          invoiceNumber: invoice.invoiceNumber,
          currency: invoice.currency,
          buyerCountry: contact?.addressCountry,
        })?.reference ?? null,
    };
    return { invoice, input, options, lineItems, related, tenant, contact };
  }

  /**
   * XRechnung 3.0 (UBL) of an issued invoice or credit note, for a company
   * taxed in Germany: every German business has had to accept EN 16931
   * e-invoices since 2025 and must issue them from 2027/2028
   * (§ 27 Abs. 38 UStG). `leitwegId` routes it to a public buyer.
   */
  async generateInvoiceXRechnung(db: TenantDb, tenantId: string, invoiceId: string, leitwegId?: string | null): Promise<string> {
    const { tenant, contact, input, options } = await this.ublInput(db, tenantId, invoiceId);
    assertXRechnungCountry(tenant);
    const x = xrechnungInput(tenant, input, options, leitwegIdFor(contact, leitwegId));
    return generateXRechnungXml(x.input, x.options);
  }

  /**
   * ZUGFeRD 2.x / Factur-X 1.0: the invoice PDF as PDF/A-3 with the CII XML
   * of the same data embedded, for a company whose pack lists the format.
   * Since 2025 a German buyer must accept it as an e-invoice
   * (§ 14 Abs. 1 UStG; BMF letter of 15 October 2024, Rz. 35). The profile
   * is EN 16931, or XRECHNUNG for a public buyer with a Leitweg-ID.
   */
  async generateInvoiceZugferd(
    db: TenantDb,
    tenantId: string,
    invoiceId: string,
    request: { profile?: string | null; leitwegId?: string | null } = {},
  ): Promise<{ filename: string; content: Buffer }> {
    const { invoice, tenant, contact, input, options, lineItems, related } = await this.ublInput(db, tenantId, invoiceId);
    const flavor = assertHybridPdfCountry(tenant);
    const leitwegId = leitwegIdFor(contact, request.leitwegId);
    const profile = ciiProfileOf(request.profile, leitwegId);
    const x = xrechnungInput(tenant, input, options, leitwegId);
    const xml = generateCiiXml(x.input, hybridCiiOptions(x.input, x.options, flavor, profile, documentLanguageOf(invoice.language)));
    const totals = computeVatBreakdown(lineItems, { reverseCharge: invoice.reverseCharge });
    const content = await this.invoicePdfService.generate(invoice, contact, tenant, lineItems, totals, related, { xml, profile, flavor });
    return { filename: `${invoiceFileBase(invoice)}.${flavor === "zugferd" ? "zugferd" : "factur-x"}.pdf`, content };
  }

  /** The German (BR-DE) pre-flight for the XRechnung export. */
  async checkInvoiceXRechnung(
    db: TenantDb,
    tenantId: string,
    invoiceId: string,
    leitwegId?: string | null,
  ): Promise<{ issues: XRechnungIssue[] }> {
    const { tenant, contact, input, options } = await this.ublInput(db, tenantId, invoiceId);
    assertXRechnungCountry(tenant);
    const x = xrechnungInput(tenant, input, options, leitwegIdFor(contact, leitwegId));
    return { issues: validateXRechnung(x.input, x.options) };
  }

  /**
   * Legal-content check of a document (drafts too): the CZ/SK mandatory
   * fields, plus the Peppol rules for an issued invoice to a foreign buyer.
   */
  async checkInvoice(
    db: TenantDb,
    tenantId: string,
    invoiceId: string,
  ): Promise<{ issues: ((RequirementIssue & { scheme: "law" }) | (PeppolIssue & { scheme: "peppol" }))[] }> {
    const [invoice] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, invoiceId)).limit(1);
    if (!invoice) throw new NotFoundException(`Invoice ${invoiceId} not found`);
    const [liveTenant] = await db.select().from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
    if (!liveTenant) throw new NotFoundException(`Tenant ${tenantId} not found`);
    const [liveContact] = invoice.contactId
      ? await db.select().from(schema.contacts).where(eq(schema.contacts.id, invoice.contactId)).limit(1)
      : [];
    // An issued document is checked as it was issued (its snapshot), a draft against live data.
    const { tenant, contact } = documentParties(invoice, liveTenant, liveContact);
    const lineItems = await db.select().from(schema.invoiceLineItems).where(eq(schema.invoiceLineItems.invoiceId, invoiceId));

    // CZ and SK get the ZDPH / ZDPH-SK rules, a country-pack company (DE, GB, AU, …) its own pack's.
    const law = checkInvoiceRequirements(requirementsInput(invoice, tenant, contact, lineItems)).map((i) => ({ ...i, scheme: "law" as const }));

    let peppol: (PeppolIssue & { scheme: "peppol" })[] = [];
    const eDocument = invoice.documentType === "invoice" || invoice.documentType === "credit_note";
    const peppolBound = invoice.invoiceNumber && eDocument && contact && peppolRelevant(contact) && lineItems.length;
    if (peppolBound && documentIsSealed(invoice, lineItems, liveContact)) {
      // The rules would read envelopes. What matters is that it can't go at all (see `documentSealed`).
      peppol = [{ rule: "", field: "document", code: "sealed", severity: "error", scheme: "peppol" }];
    } else if (peppolBound) {
      const { issues } = await this.checkInvoiceUbl(db, tenantId, invoiceId);
      // The law check already reports what both would say about names and addresses.
      const seen = new Set(law.map((i) => `${i.field}:${i.code}`));
      peppol = issues.filter((i) => !seen.has(`${i.field}:${i.code}`)).map((i) => ({ ...i, scheme: "peppol" as const }));
    }
    return { issues: [...law, ...peppol] };
  }

  /**
   * Whether the document carries text encrypted in the browser (Důvěrný
   * režim). Such a document never goes over Peppol: the law wants the sent
   * XML archived in readable form, and the server cannot read it.
   */
  async documentSealed(db: TenantDb, invoiceId: string): Promise<boolean> {
    const [invoice] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, invoiceId)).limit(1);
    if (!invoice) throw new NotFoundException(`Invoice ${invoiceId} not found`);
    const [contact] = invoice.contactId ? await db.select().from(schema.contacts).where(eq(schema.contacts.id, invoice.contactId)).limit(1) : [];
    const lineItems = await db.select().from(schema.invoiceLineItems).where(eq(schema.invoiceLineItems.invoiceId, invoiceId));
    return documentIsSealed(invoice, lineItems, contact);
  }

  /** FatturaPA (Italy) or RO e-Factura of an issued invoice or credit note, see national-einvoice.ts. */
  async generateNationalEInvoice(
    db: TenantDb,
    tenantId: string,
    invoiceId: string,
    format: NationalEInvoiceFormat,
    request: { supply?: "services" | "goods" } = {},
  ): Promise<{ filename: string; xml: string }> {
    return buildNationalEInvoice(format, await this.ublInput(db, tenantId, invoiceId), request);
  }

  /** Peppol pre-flight for the UBL export: what an access point would reject or flag. */
  async checkInvoiceUbl(db: TenantDb, tenantId: string, invoiceId: string): Promise<{ issues: PeppolIssue[] }> {
    const { input, options } = await this.ublInput(db, tenantId, invoiceId);
    return { issues: validatePeppolInvoice(input, options) };
  }
}

const FILE_PREFIX: Record<DocumentLanguage, Record<"invoice" | "proforma" | "credit_note" | "quote", string>> = {
  ...EXTRA_FILE_PREFIX,
  cs: { invoice: "faktura", proforma: "zalohova-faktura", credit_note: "dobropis", quote: "nabidka" },
  sk: { invoice: "faktura", proforma: "zalohova-faktura", credit_note: "dobropis", quote: "cenova-ponuka" },
  en: { invoice: "invoice", proforma: "proforma-invoice", credit_note: "credit-note", quote: "quote" },
};

/**
 * "faktura-2_11_2026": the kind of document in the language it is written in (not the
 * language of whoever downloads it) and its number, safe in a file name and a mail header.
 */
/** What the browser made or decrypted for one e-mail (see `sendInvoice`): a sealed invoice's PDF/ISDOC, decrypted attachments. */
export interface SealedDocumentFiles {
  pdf?: Buffer;
  isdoc?: Buffer;
  extra?: EmailAttachment[];
}

export function invoiceFileBase(invoice: { invoiceNumber: string | null; documentType: string; language: string }): string {
  const lang = documentLanguageOf(invoice.language);
  const prefix = FILE_PREFIX[lang][invoice.documentType as keyof (typeof FILE_PREFIX)["cs"]] ?? FILE_PREFIX[lang].invoice;
  const draft = { cs: "koncept", sk: "koncept", en: "draft", ...EXTRA_FILE_DRAFT }[lang];
  return `${prefix}-${invoice.invoiceNumber ? invoice.invoiceNumber.replace(/[^\w.-]+/g, "_") : draft}`;
}
