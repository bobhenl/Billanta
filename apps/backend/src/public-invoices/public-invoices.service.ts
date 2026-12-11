import { ConflictException, Injectable, Logger, NotFoundException, Optional } from "@nestjs/common";
import { asc, eq, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "../../drizzle/schema";
import { clientCipher, czechAccountToIban, finnishPaymentFor, replaceEnvelopes, sealedQrInvoiceString, type DocumentTaxRounding, type InvoicePdfModel, type SealedQrInvoicePlan } from "@faktur/cz-compliance";
import { DbService } from "../db/db.service";
import { drizzleTx } from "../db/drizzle-tx";
import { InvoicesService } from "../invoices/invoices.service";
import { NotificationsService } from "../notifications/notifications.service";
import { EmailService } from "../email/email.service";
import { ABUSE_PAUSE_THRESHOLD } from "../abuse/sending-guard";
import { resolveInvoiceToken } from "../public-links/resolve";
import { showsBrandCredit } from "../invoices/brand-credit";
import { computeVatBreakdown, documentTaxRounding, type InvoiceVatBreakdown } from "../invoices/invoice-total.util";
import { isSealed } from "../vault/sealed";
import { documentBuyerTexts } from "../vault/vault-email";
import { recordInvoiceDownload } from "../invoices/invoice-downloads";

export type AbuseReason = "fraud" | "not_ordered" | "spam" | "other";

/**
 * Deliberately loose (not a strict RFC-4122 version check) — this only
 * needs to reject obviously-malformed input before it ever reaches a
 * `::uuid` cast in Postgres (which would otherwise raise a raw driver
 * error, not a clean 404). The real access control is the link secret
 * being an unguessable random value with a unique index, not this regex.
 * Link segments themselves are checked by `resolveInvoiceToken`.
 */
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// `type` (not `interface`) deliberately — `DbService.db.execute<TRow>()`
// constrains `TRow extends Record<string, unknown>`, and a plain object
// type literal alias satisfies that structurally (TS infers a compatible
// implicit index signature for it), whereas a named `interface` does not
// (tsc: "Index signature for type 'string' is missing").
type PublicInvoiceHeaderRow = {
  id?: string;
  tenant_id?: string;
  invoice_number: string | null;
  variable_symbol: string | null;
  issue_date: string | Date | null;
  due_date: string | Date | null;
  currency: string;
  status: string;
  amount_paid: string | null;
  payment_method: string;
  payment_method_label: string | null;
  payment_instructions: string | null;
};

export type PublicInvoiceLineItemRow = {
  description: string;
  quantity: string;
  unit_price: string;
  vat_rate: string | null;
  sort_order: number;
  discount_percent?: string | null;
  /** Category "amounts": the item's sealed quantity, price, rate and discount. */
  enc_amounts?: string | null;
};

type PublicInvoiceSupplierRow = {
  company_name: string;
  bank_account_iban: string | null;
  bank_account_number: string | null;
  bank_account_bank_code: string | null;
  /** Missing until rls-policies.sql is re-applied after deploy. */
  tax_country?: string | null;
  /** Settings → Country and documents (0155); null = the pack decides. Missing until rls-policies.sql is re-applied. */
  payment_qr?: boolean | null;
  /** 'national' / 'rf' for a Finnish seller, null = automatic. Missing until rls-policies.sql is re-applied. */
  fi_reference?: string | null;
};

type PublicQrDetailsRow = {
  supplier_ico: string | null;
  supplier_dic: string | null;
  supplier_vat_payer: boolean;
  customer_ico: string | null;
  customer_dic: string | null;
  taxable_supply_date: string | Date | null;
  document_type: string;
  reverse_charge: boolean;
  exchange_rate: string | null;
  order_number: string | null;
  customer_country: string | null;
};

export interface PublicInvoiceLineItemView {
  /** Empty when encrypted in Důvěrný režim (see `confidential`): the server has no key. */
  description: string;
  confidential?: true;
  /**
   * The ciphertext for the client's browser, which may hold the document
   * key from the link fragment (`#k=`). The wrapped key is left out, and
   * `keyId` is null for a text sealed with the company key the client never gets.
   */
  sealed?: { cipher: string; keyId: string | null };
  /** Category "amounts": the item's amounts as client ciphertext; the plain numbers are then the placeholder. */
  sealedAmounts?: { cipher: string; keyId: string | null };
  quantity: number;
  unitPrice: number;
  vatRate: number | null;
  discountPercent: number;
  sortOrder: number;
}

export interface PublicInvoiceSupplierView {
  companyName: string;
  bankAccountIban: string | null;
  bankAccountNumber: string | null;
  bankAccountBankCode: string | null;
  /** Tax country (tenants.country): a pack country gets an EPC QR, not SPAYD. */
  country: string | null;
  /** Settings → Country and documents as the invoice was issued; null = as the country pack says. */
  paymentQr: boolean | null;
}

export interface PublicInvoiceView {
  invoiceNumber: string | null;
  variableSymbol: string | null;
  issueDate: string | null;
  dueDate: string | null;
  currency: string;
  status: string;
  lineItems: PublicInvoiceLineItemView[];
  /** Derived from `lineItems` — `invoices` has no stored subtotal/vat/total
   *  columns (see the note in `drizzle/rls-policies.sql`'s
   *  `get_public_invoice_view` comment), so these are computed here rather
   *  than sourced from any column. */
  subtotal: number | null;
  vatTotal: number | null;
  total: number | null;
  /** Důvěrný režim "amounts": the totals are null and the browser computes them from `sealedAmounts`. */
  amountsSealed: boolean;
  /** Reverse charge (no VAT), for the browser's own totals of sealed amounts. */
  reverseCharge: boolean;
  /** Received so far (partial payments); the QR/portal ask for the rest. */
  amountPaid: number;
  /** Built-in method key, plus the custom label/instructions (Settings → Způsoby úhrady). */
  paymentMethod: string;
  paymentMethodLabel: string | null;
  paymentInstructions: string | null;
  /** `null` only if the tenant row was somehow missing (shouldn't happen —
   *  `invoices.tenantId` is a NOT NULL FK) — never omitted silently, so the
   *  frontend can distinguish "no bank account configured yet" (fields
   *  present but null) from this edge case. */
  supplier: PublicInvoiceSupplierView | null;
  /** Files the supplier chose to show in the portal (`get_public_invoice_attachments`). */
  attachments: { id: string; filename: string; mime: string; sizeBytes: number }[];
  /**
   * QR Faktura (SID) string — invoice number, dates, both parties' IČO/DIČ,
   * VAT recap — for the portal's "QR Platba + Faktura" code (X-INV field).
   * Null when the invoice has no number yet.
   */
  qrInvoice: string | null;
  /**
   * Sealed amounts: the same QR Faktura without its sums, for the client's
   * browser to fill with the totals it opens (`sealedQrInvoiceString`).
   */
  qrInvoicePlan: SealedQrInvoicePlan | null;
  /** Sealed amounts: each payment's sums as client ciphertext, oldest first; the browser subtracts them. */
  sealedPayments: { cipher: string; keyId: string | null }[];
  /** Buyer's country as on the document; with the IBAN it picks SPAYD or PAY by square. */
  buyerCountry: string | null;
  /**
   * A Finnish seller's payment reference (grouped for reading) and virtual
   * barcode, the same as on the PDF. The barcode only while a euro amount is
   * left to pay.
   */
  finnishPayment: { reference: string; display: string; creditorReference: string | null; virtualBarcode: string | null } | null;
  /** Quotes only: whether the client may still answer, and the answer if given. */
  quote: { canRespond: boolean; response: "accepted" | "rejected" | null; respondedAt: string | null; name: string | null } | null;
  /** The company accepts cards (own Stripe) and something is left to pay: show "Pay by card". */
  cardPayment: boolean;
  /** Sealed amounts: what card payment charges, the one sum the user chose to store in plain; null otherwise. */
  cardAmount: number | null;
  /** Issued in the demo playground: fictional, no payment details (src/demo/). */
  demo: boolean;
  /**
   * The "Vystaveno v Billantě" line under the page, with the issuer's
   * referral code for its link; null when a paid company switched it off
   * (src/invoices/brand-credit.ts).
   */
  brandCredit: { ref: string | null } | null;
  /**
   * Důvěrný režim, category "contacts": the buyer's sealed name, address and
   * contact person as the PDF prints them, as client ciphertext (like a
   * sealed item's `sealed`). The page never shows them; the client's browser
   * opens them only to draw the PDF. Empty for a readable buyer.
   */
  sealedBuyer: { cipher: string; keyId: string | null }[];
}

type BrandCreditRow = {
  plan_enforced: boolean;
  trial_plan: string | null;
  trial_started_at: string | Date | null;
  trial_ends_at: string | Date | null;
  prepaid_plan: string | null;
  prepaid_until: string | null;
  subscription_plan: string | null;
  subscription_status: string;
  is_demo: boolean;
  brand_credit_off: boolean | null;
  referral_code: string | null;
};

type PublicAttachmentRow = { id: string; filename: string; mime: string; size_bytes: number };

/**
 * Backs the public, unauthenticated client-portal endpoint
 * (`PublicInvoicesController`). Every read here goes through one of the
 * three narrow `SECURITY DEFINER` functions in `drizzle/rls-policies.sql`
 * (`get_public_invoice_view`, `get_public_invoice_line_items`,
 * `get_public_invoice_supplier_info`) via the shared pool (`DbService.db`)
 * — there is no `req.tenantDb` in this flow (no tenant context exists yet;
 * see `PublicInvoicesController`'s doc comment), and there must never be a
 * plain, un-scoped query against `invoices`/`invoice_line_items`/`tenants`
 * added here. If a future change needs another column, extend one of those
 * three SQL functions deliberately rather than bypassing them.
 */
@Injectable()
export class PublicInvoicesService {
  private readonly logger = new Logger(PublicInvoicesService.name);

  constructor(
    private readonly dbService: DbService,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly email?: EmailService,
    @Optional() private readonly invoices?: InvoicesService,
  ) {}

  /**
   * A recipient reports a document they did not expect (possible fake
   * invoice). Stored once per invoice and reporter; enough distinct
   * reporters within 7 days pause the company's e-mail sending until the
   * operator reviews it. The company itself is not told who reported.
   * Never throws for an unknown token, so it reveals nothing.
   */
  async reportAbuse(link: string, reason: AbuseReason, message: string | null, reporterEmail: string | null, bucket: string): Promise<void> {
    const token = await resolveInvoiceToken(this.dbService.db, link);
    if (!token) return;
    const rows = await this.dbService.db.execute<{
      tenant_id: string;
      invoice_id: string;
      invoice_number: string | null;
      company_name: string;
      reporters: number;
      paused: boolean;
    }>(sql`SELECT * FROM report_invoice_abuse(${token}, ${reason}, ${message}, ${reporterEmail}, ${bucket}, ${ABUSE_PAUSE_THRESHOLD})`);
    const hit = rows[0];
    if (!hit) return;
    const title = `Nahlášený doklad ${hit.invoice_number ?? ""} (${hit.company_name})`;
    const body =
      `Důvod: ${reason}. Nahlášení od ${hit.reporters} různých příjemců za 7 dní` +
      (hit.paused ? " – odesílání e-mailů firmy je pozastaveno." : ".") +
      (message ? ` Zpráva: ${message}` : "") +
      (reporterEmail ? ` Kontakt: ${reporterEmail}` : "") +
      ` Tenant: ${hit.tenant_id}`;
    const to = process.env.ABUSE_REPORT_EMAIL;
    if (!to || !this.email) {
      this.logger.warn(`${title}: ${body}`);
      return;
    }
    await this.email.sendPlatformEmail({ to, title, body }).catch((err) => this.logger.error(`Abuse report e-mail failed: ${err}`));
  }

  /** True when the company behind the link is suspended; the portal then shows nothing. */
  private async isBlocked(token: string): Promise<boolean> {
    const rows = await this.dbService.db.execute<{ blocked: boolean }>(sql`SELECT public_invoice_blocked(${token}) AS blocked`);
    return Boolean(rows[0]?.blocked);
  }

  /** Bumps the share-link view counter via `record_public_invoice_view`; never throws on a bad token. */
  async recordView(link: string): Promise<void> {
    const token = await resolveInvoiceToken(this.dbService.db, link);
    if (!token) return;
    const rows = await this.dbService.db.execute<{ tenant_id: string; invoice_id: string; invoice_number: string | null; first_view: boolean }>(
      sql`SELECT * FROM record_public_invoice_view(${token})`,
    );
    const hit = rows[0];
    if (hit?.first_view) {
      this.notifications?.notify(hit.tenant_id, "invoice_viewed", {
        title: `Odběratel otevřel fakturu ${hit.invoice_number ?? ""}`,
        body: "Poprvé si ji zobrazil v klientském portálu.",
        link: `/invoices/${hit.invoice_id}`,
      });
    }
  }

  /** The client's accept/reject answer to an issued quote; 409 when already answered or not a quote. */
  async respondToQuote(link: string, response: "accepted" | "rejected", name: string, note: string | null): Promise<void> {
    const token = await resolveInvoiceToken(this.dbService.db, link);
    if (!token || (await this.isBlocked(token))) throw new NotFoundException("Invoice not found");
    const rows = await this.dbService.db.execute<{ tenant_id: string; invoice_id: string; invoice_number: string | null }>(
      sql`SELECT * FROM respond_to_public_quote(${token}, ${response}, ${name}, ${note})`,
    );
    const hit = rows[0];
    if (!hit) throw new ConflictException("Quote cannot be answered");
    const accepted = response === "accepted";
    this.notifications?.notify(hit.tenant_id, "quote_response", {
      title: `${accepted ? "Klient přijal nabídku" : "Klient odmítl nabídku"} ${hit.invoice_number ?? ""}`.trim(),
      body: [name, note].filter(Boolean).join(" – ").slice(0, 500) || undefined,
      link: `/invoices/${hit.invoice_id}`,
    });
  }

  /** `link` is the /i/ segment: a short key behind its readable prefix, or the UUID of an older link. */
  async findByPublicToken(link: string): Promise<PublicInvoiceView> {
    const token = await resolveInvoiceToken(this.dbService.db, link);
    if (!token || (await this.isBlocked(token))) {
      throw new NotFoundException("Invoice not found");
    }

    const headerRows = await this.dbService.db.execute<PublicInvoiceHeaderRow>(
      sql`SELECT * FROM get_public_invoice_view(${token})`,
    );
    const header = headerRows[0];
    if (!header) {
      // No row for this token — either it never existed or (in principle)
      // was regenerated. Same 404 shape as the malformed-token case above:
      // an external caller can never tell "wrong shape" from "right shape,
      // no match" apart.
      throw new NotFoundException("Invoice not found");
    }

    const [lineItemRows, supplierRows, attachmentRows, qrRows, quoteRows, cardRows, demoRows, creditRows] = await Promise.all([
      this.dbService.db.execute<PublicInvoiceLineItemRow>(
        sql`SELECT * FROM get_public_invoice_line_items(${token})`,
      ),
      this.dbService.db.execute<PublicInvoiceSupplierRow>(
        sql`SELECT * FROM get_public_invoice_supplier_info(${token})`,
      ),
      this.dbService.db.execute<PublicAttachmentRow>(sql`SELECT * FROM get_public_invoice_attachments(${token})`),
      this.dbService.db.execute<PublicQrDetailsRow>(sql`SELECT * FROM get_public_invoice_qr_details(${token})`),
      this.dbService.db.execute<{ client_response: "accepted" | "rejected" | null; client_responded_at: string | Date | null; client_response_name: string | null }>(
        sql`SELECT * FROM get_public_quote_response(${token})`,
      ),
      this.dbService.db.execute<{ document_type: string }>(sql`SELECT document_type FROM get_public_card_payment_target(${token})`),
      this.dbService.db.execute<{ demo: boolean }>(sql`SELECT public_invoice_demo(${token}) AS demo`),
      this.dbService.db.execute<BrandCreditRow>(sql`SELECT * FROM get_public_invoice_brand_credit(${token})`),
    ]);
    const demo = demoRows[0]?.demo === true;
    const quoteRow = quoteRows[0];

    const lineItems: PublicInvoiceLineItemView[] = lineItemRows.map((row) => ({
      description: isSealed(row.description) ? "" : row.description,
      ...(isSealed(row.description) ? { confidential: true as const, sealed: clientCipher(row.description) } : {}),
      quantity: Number(row.quantity),
      unitPrice: Number(row.unit_price),
      vatRate: row.vat_rate != null ? Number(row.vat_rate) : null,
      discountPercent: Number(row.discount_percent ?? 0),
      sortOrder: row.sort_order,
      ...(isSealed(row.enc_amounts) ? { sealedAmounts: clientCipher(row.enc_amounts!) } : {}),
    }));
    // The items are sealed all together or not at all (the API refuses a mix).
    const amountsSealed = lineItemRows.some((row) => isSealed(row.enc_amounts));

    const supplierRow = supplierRows[0];
    const qr = qrRows[0];
    const breakdown = publicInvoiceBreakdown(lineItemRows, qr?.reverse_charge === true, documentTaxRounding(supplierRow?.tax_country, header.currency));
    const total = breakdown.totalWithVat;
    let qrInvoice: string | null = null;
    let qrInvoicePlan: SealedQrInvoicePlan | null = null;
    if (header.invoice_number && header.issue_date && qr) {
      const day = (d: string | Date | null | undefined) => (d ? new Date(d).toISOString().slice(0, 10) : undefined);
      // Everything but the sums; for sealed amounts the client's browser adds those.
      const plan: SealedQrInvoicePlan = {
        invoiceNumber: header.invoice_number,
        issueDate: day(header.issue_date)!,
        currency: header.currency,
        dueDate: day(header.due_date),
        taxableSupplyDate: day(qr.taxable_supply_date),
        variableSymbol: header.variable_symbol ?? undefined,
        orderNumber: qr.order_number ?? undefined,
        supplierIco: qr.supplier_ico ?? undefined,
        supplierDic: qr.supplier_dic ?? undefined,
        customerIco: qr.customer_ico ?? undefined,
        customerDic: qr.customer_dic ?? undefined,
        vatPayer: qr.supplier_vat_payer === true,
        documentType: qr.document_type === "proforma" ? 0 : qr.document_type === "credit_note" ? 1 : undefined,
        advance: qr.document_type === "proforma",
        reverseCharge: qr.reverse_charge === true,
        exchangeRate: qr.exchange_rate ? Number(qr.exchange_rate) : undefined,
        iban:
          supplierRow?.bank_account_iban ??
          (supplierRow?.bank_account_number
            ? (czechAccountToIban(supplierRow.bank_account_number, supplierRow.bank_account_bank_code) ?? undefined)
            : undefined),
        software: "Billanta",
      };
      if (amountsSealed) qrInvoicePlan = plan;
      else qrInvoice = sealedQrInvoiceString(plan, breakdown);
    }
    const sealedPaid = amountsSealed && header.id && header.tenant_id ? await this.sealedPayments(header.tenant_id, header.id) : null;

    return {
      invoiceNumber: header.invoice_number,
      variableSymbol: header.variable_symbol,
      issueDate: header.issue_date ? new Date(header.issue_date).toISOString() : null,
      dueDate: header.due_date ? new Date(header.due_date).toISOString() : null,
      currency: header.currency,
      status: header.status,
      lineItems,
      subtotal: amountsSealed ? null : breakdown.totalWithoutVat,
      vatTotal: amountsSealed ? null : breakdown.totalVat,
      total: amountsSealed ? null : total,
      amountsSealed,
      reverseCharge: qr?.reverse_charge === true,
      amountPaid: Number(header.amount_paid ?? 0),
      paymentMethod: header.payment_method,
      paymentMethodLabel: header.payment_method_label,
      paymentInstructions: header.payment_instructions,
      // A demo's account is made up: no payment QR may be built from it.
      supplier: supplierRow
        ? {
            companyName: supplierRow.company_name,
            bankAccountIban: demo ? null : supplierRow.bank_account_iban,
            bankAccountNumber: demo ? null : supplierRow.bank_account_number,
            bankAccountBankCode: demo ? null : supplierRow.bank_account_bank_code,
            country: supplierRow.tax_country ?? null,
            paymentQr: supplierRow.payment_qr ?? null,
          }
        : null,
      attachments: attachmentRows.map((r) => ({ id: r.id, filename: r.filename, mime: r.mime, sizeBytes: r.size_bytes })),
      qrInvoice,
      qrInvoicePlan,
      sealedPayments: sealedPaid?.payments ?? [],
      buyerCountry: qr?.customer_country ?? null,
      finnishPayment: demo ? null : this.finnishPayment(header, supplierRow, qr, amountsSealed ? null : total),
      quote: quoteRow
        ? {
            canRespond: header.status === "issued" && !quoteRow.client_response,
            response: quoteRow.client_response,
            respondedAt: quoteRow.client_responded_at ? new Date(quoteRow.client_responded_at).toISOString() : null,
            name: quoteRow.client_response_name,
          }
        : null,
      // Sealed amounts: only after the user allowed card payment for this document (a plain amount to charge).
      cardPayment:
        header.status === "issued" &&
        ["invoice", "proforma"].includes(cardRows[0]?.document_type ?? "") &&
        (amountsSealed ? (sealedPaid?.cardAmount ?? 0) > 0 : total - Number(header.amount_paid ?? 0) > 0.005),
      cardAmount: amountsSealed && (sealedPaid?.cardAmount ?? 0) > 0 ? sealedPaid!.cardAmount : null,
      demo,
      brandCredit: brandCreditOfRow(creditRows[0]),
      sealedBuyer: header.id && header.tenant_id ? await this.sealedBuyer(header.tenant_id, header.id) : [],
    };
  }


  /** As `InvoicePdfService.finnishRows`: no reference without a number, none for a quote or a non-transfer payment. */
  private finnishPayment(
    header: { invoice_number: string | null; currency: string; status: string; payment_method: string | null; amount_paid: string | null; due_date: string | Date | null },
    supplier: PublicInvoiceSupplierRow | undefined,
    qr: PublicQrDetailsRow | undefined,
    total: number | null,
  ): PublicInvoiceView["finnishPayment"] {
    if (!supplier || !header.invoice_number || header.payment_method !== "bank_transfer" || qr?.document_type === "quote") return null;
    const due = total === null || header.status === "paid" || header.status === "cancelled" ? 0 : Math.max(0, Math.round((total - Number(header.amount_paid ?? 0)) * 100) / 100);
    const fi = finnishPaymentFor(supplier.tax_country, { fiReference: supplier.fi_reference === "national" || supplier.fi_reference === "rf" ? supplier.fi_reference : null }, {
      invoiceNumber: header.invoice_number,
      currency: header.currency,
      buyerCountry: qr?.customer_country,
      iban: supplier.bank_account_iban,
      amountDue: due,
      dueDate: header.due_date ? new Date(header.due_date).toISOString().slice(0, 10) : null,
    });
    return fi ? { reference: fi.reference, display: fi.display, creditorReference: fi.creditorReference, virtualBarcode: fi.virtualBarcode } : null;
  }

  /**
   * The sealed payments and the allowed card amount of a document with
   * sealed amounts, read in an RLS-scoped transaction like `sealedBuyer`.
   */
  private async sealedPayments(tenantId: string, invoiceId: string): Promise<{ payments: { cipher: string; keyId: string | null }[]; cardAmount: number }> {
    try {
      return await this.dbService.sql.begin(async (tx) => {
        await tx`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`;
        const db = drizzleTx(tx, schema) as PostgresJsDatabase<typeof schema>;
        const p = schema.invoiceSealedPayments;
        const rows = await db.select({ encAmount: p.encAmount }).from(p).where(eq(p.invoiceId, invoiceId)).orderBy(asc(p.createdAt));
        const [invoice] = await db.select({ cardAmount: schema.invoices.cardAmount }).from(schema.invoices).where(eq(schema.invoices.id, invoiceId)).limit(1);
        return { payments: rows.map((r) => clientCipher(r.encAmount)), cardAmount: Number(invoice?.cardAmount ?? 0) };
      });
    } catch (err) {
      // Without them the page asks for the whole total, as before payments could be sealed.
      this.logger.warn(`Sealed payments lookup failed for ${invoiceId}: ${err}`);
      return { payments: [], cardAmount: 0 };
    }
  }

  /**
   * The sealed buyer texts of one document, read like `pdfModel` does: the
   * tenant id comes from the SECURITY DEFINER view row and the query runs in
   * an RLS-scoped transaction for that tenant only.
   */
  private async sealedBuyer(tenantId: string, invoiceId: string): Promise<{ cipher: string; keyId: string | null }[]> {
    try {
      return await this.dbService.sql.begin(async (tx) => {
        await tx`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`;
        const db = drizzleTx(tx, schema) as PostgresJsDatabase<typeof schema>;
        const i = schema.invoices;
        const c = schema.contacts;
        const [invoice] = await db
          .select({ buyerSnapshot: i.buyerSnapshot, buyerContactPerson: i.buyerContactPerson, contactId: i.contactId })
          .from(i)
          .where(eq(i.id, invoiceId))
          .limit(1);
        if (!invoice) return [];
        const [contact] = invoice.contactId
          ? await db
              .select({ legalName: c.legalName, addressStreet: c.addressStreet, addressCity: c.addressCity, addressPostalCode: c.addressPostalCode })
              .from(c)
              .where(eq(c.id, invoice.contactId))
              .limit(1)
          : [];
        return sealedBuyerCiphers(invoice, contact ?? null);
      });
    } catch (err) {
      // The page works without it; only the browser PDF of a sealed buyer is then unavailable.
      this.logger.warn(`Sealed buyer lookup failed for ${invoiceId}: ${err}`);
      return [];
    }
  }

  /**
   * The invoice PDF for the /i/ page, the same document the dashboard renders.
   * The token passes exactly the view's checks (link resolution, suspended
   * company, `get_public_invoice_view`); drafts have no number and are 404 too.
   * The tenant id comes from that SECURITY DEFINER row, and the render then
   * runs in an ordinary RLS-scoped transaction for that tenant only.
   */
  async generatePdf(link: string): Promise<{ filename: string; content: Buffer }> {
    const token = await resolveInvoiceToken(this.dbService.db, link);
    if (!token || !this.invoices || (await this.isBlocked(token))) throw new NotFoundException("Invoice not found");
    const rows = await this.dbService.db.execute<{ id: string; tenant_id: string; invoice_number: string | null; status: string }>(
      sql`SELECT id, tenant_id, invoice_number, status FROM get_public_invoice_view(${token})`,
    );
    const hit = rows[0];
    if (!hit || !hit.invoice_number || ["draft", "pending_review"].includes(hit.status)) throw new NotFoundException("Invoice not found");
    const invoices = this.invoices;
    const content = await this.dbService.sql.begin(async (tx) => {
      // Actor "customer" and no user: the history says the buyer took it, and nothing about who they are.
      await tx`SELECT set_config('app.current_tenant_id', ${hit.tenant_id}, true), set_config('app.current_actor', 'customer', true)`;
      const db = drizzleTx(tx, schema) as PostgresJsDatabase<typeof schema>;
      const pdf = await invoices.generateInvoicePdf(db, hit.tenant_id, hit.id);
      await recordInvoiceDownload(db, hit.tenant_id, hit.id, "PDF", { action: "downloaded_public", userId: null, label: hit.invoice_number });
      return pdf;
    });
    return { filename: pdfFilename(hit.invoice_number), content: content as Buffer };
  }

  /**
   * Důvěrný režim: what the client's browser needs to draw the PDF of an
   * encrypted document with the key from its link (the server cannot print
   * it). Item texts go out as the same document-key ciphertext the page
   * already gets; sealed notes are left out, as on the page, since the
   * link's key is only for the items.
   */
  async pdfModel(link: string): Promise<{ filename: string; model: InvoicePdfModel }> {
    const token = await resolveInvoiceToken(this.dbService.db, link);
    if (!token || !this.invoices || (await this.isBlocked(token))) throw new NotFoundException("Invoice not found");
    const rows = await this.dbService.db.execute<{ id: string; tenant_id: string; invoice_number: string | null; status: string }>(
      sql`SELECT id, tenant_id, invoice_number, status FROM get_public_invoice_view(${token})`,
    );
    const hit = rows[0];
    if (!hit || !hit.invoice_number || ["draft", "pending_review"].includes(hit.status)) throw new NotFoundException("Invoice not found");
    const invoices = this.invoices;
    // The client's page fetches this only when the buyer clicks download, so it counts as one.
    const { model } = await this.dbService.sql.begin(async (tx) => {
      await tx`SELECT set_config('app.current_tenant_id', ${hit.tenant_id}, true), set_config('app.current_actor', 'customer', true)`;
      const db = drizzleTx(tx, schema) as PostgresJsDatabase<typeof schema>;
      const result = await invoices.invoicePdfModel(db, hit.tenant_id, hit.id);
      await recordInvoiceDownload(db, hit.tenant_id, hit.id, "PDF", { action: "downloaded_public", userId: null, label: hit.invoice_number });
      return result;
    });
    return { filename: pdfFilename(hit.invoice_number), model: clientPdfModel(model) };
  }

  /** One portal attachment by token + id (`get_public_invoice_attachment`); 404 for anything else. */
  async downloadAttachment(link: string, attachmentId: string) {
    const token = UUID_PATTERN.test(attachmentId) ? await resolveInvoiceToken(this.dbService.db, link) : null;
    if (!token || (await this.isBlocked(token))) throw new NotFoundException("Attachment not found");
    const rows = await this.dbService.db.execute<{ filename: string; mime: string; data: string }>(
      sql`SELECT * FROM get_public_invoice_attachment(${token}, ${attachmentId})`,
    );
    const row = rows[0];
    if (!row) throw new NotFoundException("Attachment not found");
    return { filename: row.filename, mime: row.mime, content: Buffer.from(row.data, "base64") };
  }
}

/**
 * The PDF model as the client may see it: sealed item texts without the
 * company-key wrap (`clientCipher`, as on the page), sealed notes dropped.
 * The same goes for sealed buyer texts, also inside composed lines like
 * "PSČ Město". A plain document comes back unchanged.
 */
export function clientPdfModel(model: InvoicePdfModel): InvoicePdfModel {
  const note = (v: string | null) => (isSealed(v) ? null : v);
  const buyer = (text: string) => replaceEnvelopes(text, (envelope) => clientCipher(envelope).cipher);
  return {
    ...model,
    ...(model.customer
      ? { customer: { ...model.customer, name: buyer(model.customer.name), lines: model.customer.lines.map((l) => ({ ...l, text: buyer(l.text) })) } }
      : {}),
    noteAbove: note(model.noteAbove),
    notes: { ...model.notes, noteBelow: note(model.notes.noteBelow) },
    table: {
      ...model.table,
      items: model.table.items.map((i) => (isSealed(i.description) ? { ...i, description: clientCipher(i.description).cipher } : i)),
    },
    // Sealed amounts go out like the item texts, without the company-key wrap.
    ...(model.sealedAmounts
      ? {
          sealedAmounts: {
            ...model.sealedAmounts,
            items: model.sealedAmounts.items.map((c) => (isSealed(c) ? clientCipher(c).cipher : c)),
            payments: (model.sealedAmounts.payments ?? []).map((c) => (isSealed(c) ? clientCipher(c).cipher : c)),
          },
        }
      : {}),
  };
}

/** The sealed buyer texts of a document (snapshot over contact, then contact person) as client ciphertext. */
export function sealedBuyerCiphers(
  invoice: { buyerSnapshot?: unknown; buyerContactPerson?: string | null },
  contact: { legalName?: string | null; addressStreet?: string | null; addressCity?: string | null; addressPostalCode?: string | null } | null,
): { cipher: string; keyId: string | null }[] {
  return documentBuyerTexts(invoice, contact)
    .filter((t): t is string => isSealed(t))
    .map((t) => clientCipher(t));
}

/** `<invoice number>.pdf`, safe inside a quoted Content-Disposition filename (ASCII only, no quotes or path parts). */
export function pdfFilename(invoiceNumber: string): string {
  const base = invoiceNumber
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^[.-]+|[.-]+$/g, "")
    .slice(0, 64);
  return `${base || "invoice"}.pdf`;
}

/**
 * The /i/ page totals, computed exactly like the PDF (computeVatBreakdown):
 * line discounts taken off, no VAT under reverse charge, rounded per rate.
 */
export function publicInvoiceBreakdown(
  rows: PublicInvoiceLineItemRow[],
  reverseCharge: boolean,
  taxRounding: DocumentTaxRounding | null = null,
): InvoiceVatBreakdown {
  return computeVatBreakdown(
    rows.map((row) => ({ quantity: row.quantity, unitPrice: row.unit_price, vatRate: row.vat_rate, discountPercent: row.discount_percent ?? null })),
    { reverseCharge, taxRounding },
  );
}

/** Whether the /i/ page shows the "Vystaveno v Billantě" line, from `get_public_invoice_brand_credit`. */
export function brandCreditOfRow(row: BrandCreditRow | undefined, now: Date = new Date()): { ref: string | null } | null {
  // No row only if the tenant vanished; the line is the default.
  if (!row) return { ref: null };
  const date = (v: string | Date | null) => (v == null ? null : new Date(v));
  const shown = showsBrandCredit(
    {
      planEnforced: row.plan_enforced,
      trialPlan: row.trial_plan,
      trialStartedAt: date(row.trial_started_at),
      trialEndsAt: date(row.trial_ends_at),
      prepaidPlan: row.prepaid_plan,
      prepaidUntil: row.prepaid_until,
      subscriptionPlan: row.subscription_plan,
      subscriptionStatus: row.subscription_status,
      isDemo: row.is_demo,
      invoiceFormPrefs: { brandCredit: row.brand_credit_off ? false : true },
    },
    now,
  );
  return shown ? { ref: row.referral_code } : null;
}
