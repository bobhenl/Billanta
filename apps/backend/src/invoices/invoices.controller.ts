import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Headers,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UploadedFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileFieldsInterceptor, FileInterceptor } from "@nestjs/platform-express";
import { pdfFontFile } from "./invoice-pdf.service";
import { MAX_ONE_TIME_FILE_BYTES, MAX_ONE_TIME_FILES, sealedSendFiles, type UploadedPart } from "./sealed-send-files";
import type { UploadedFileLike } from "../vault/sealed-files";
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { createZodDto } from "nestjs-zod";
import { z } from "zod";
import { CombinedAuthGuard } from "../auth/combined-auth.guard";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RequireActiveSubscription } from "../billing/require-active-subscription.guard";
import { parseIdempotencyKey } from "../common/idempotency";
import { MAX_VOICE_NOTE_BYTES, VOICE_LANGUAGES, voiceLanguage, voiceNoteType } from "../ai/voice-transcription";
import { assertMayDo } from "../tenancy/permissions";
import { seesSplit, withoutSplit } from "./split-access";
import { ApiKeyRefused, ApiKeySecretsInterceptor, refuseApiKey } from "./api-key-limits";
import type { TenantScopedRequest } from "../tenancy/tenant-context.middleware";
import {
  ConvertInvoiceDto,
  CreateInvoiceDto,
  listInvoicesQuerySchema,
  UpdateInvoiceDto,
} from "./dto/create-invoice.dto";
import { CreateInvoiceDraftDto } from "./dto/create-invoice-draft.dto";
import { getHomeRate } from "../exports/home-rates";
import { tenantHomeCurrency } from "../tenants/home-currency";
import { encryptedLimit } from "../vault/sealed-files";
import { InvoiceAttachmentsService, MAX_ATTACHMENT_BYTES, MAX_ATTACHMENTS_PER_INVOICE } from "./invoice-attachments.service";
import { InvoiceImportService } from "./invoice-import.service";
import { guestInvoiceSchema } from "../guest-invoices/guest-invoices.service";
import { IMPORT_FIELDS } from "./invoice-import.util";
import { InvoicesService } from "./invoices.service";
import { assertInvoiceOpen, maskLockedRow } from "./invoice-lock";
import { BUYER_DETAILS_FIELDS } from "./buyer-details.util";
import { BuyerDetailsService } from "./buyer-details.service";
import { rateDay } from "./rate-day";
import { customSlugSchema } from "../public-links/public-link";
import { SetAccessLockDto } from "../tenancy/access-lock.dto";
import { FromOrderDto } from "../order-invoices/dto/from-order.dto";
import { recordInvoiceDownload, type DownloadFormat } from "./invoice-downloads";
import { OrderInvoicesService } from "../order-invoices/order-invoices.service";

const MAX_IMPORT_CSV_BYTES = 5 * 1024 * 1024;

/** The multipart text fields next to an import file: the user's column mapping (JSON) and the numbering switch. */
const fileImportFieldsSchema = z.object({
  mapping: z
    .string()
    .max(20_000)
    .optional()
    .transform((raw, ctx) => {
      if (!raw) return null;
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "invalid_mapping" });
        return z.NEVER;
      }
      const result = z.array(z.enum(IMPORT_FIELDS).nullable()).max(200).safeParse(parsed);
      if (!result.success) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "invalid_mapping" });
        return z.NEVER;
      }
      return result.data;
    }),
  adoptNumbering: z.enum(["1", "true", "0", "false"]).optional(),
});

const buyerDetailsRequestSchema = z.object({
  email: z.string().trim().max(200).email().optional().or(z.literal("")),
  autoIssue: z.boolean().optional(),
  // Which fields the customer must fill in; omitted = the company default.
  required: z.array(z.enum(BUYER_DETAILS_FIELDS)).max(4).optional(),
  saveAsDefault: z.boolean().optional(),
});

class BitfakturaImportDto extends createZodDto(
  z.object({
    account: z.string().trim().min(1).max(200),
    apiToken: z.string().trim().min(8).max(200),
    dryRun: z.boolean().optional(),
    /** Only the invoices of this supplier IČO (the preview lists them when there are several). */
    sellerIco: z.string().regex(/^\d{8}$/).optional(),
  }),
) {}

class PublicSlugDto extends createZodDto(z.object({ slug: customSlugSchema })) {}

class SetInvoiceLockDto extends createZodDto(z.object({ locked: z.boolean() })) {}

const verdictSchema = z.enum(["unpaid", "partly_paid", "paid"]);
/** One payment of a sealed document; the sum is an envelope, `state` the browser's verdict with it. */
class AddSealedPaymentDto extends createZodDto(
  z.object({
    enc_amount: z.string().startsWith("enc:v1:").max(4000),
    paid_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    bank_transaction_id: z.string().uuid().nullish(),
    state: z.enum(["partly_paid", "paid"]),
  }),
) {}
class DeleteSealedPaymentDto extends createZodDto(z.object({ state: verdictSchema })) {}
class CardAmountDto extends createZodDto(z.object({ amount: z.number().positive().max(1e9).nullable() })) {}
class SealCardPaymentDto extends createZodDto(z.object({ enc_amount: z.string().startsWith("enc:v1:").max(4000) })) {}

class FakturoidImportDto extends createZodDto(
  z.object({
    clientId: z.string().trim().min(8).max(200),
    clientSecret: z.string().trim().min(8).max(200),
    /** The account slug; only needed when the Fakturoid user has several accounts. */
    account: z.string().trim().max(200).optional(),
    dryRun: z.boolean().optional(),
    sellerIco: z.string().regex(/^\d{8}$/).optional(),
  }),
) {}

/** What `/create-invoice` kept in the visitor's browser (the same body the guest PDF was made from). */
class GuestImportDto extends createZodDto(z.object({ invoices: z.array(guestInvoiceSchema).min(1).max(50) })) {}

class RefreshPartiesDto extends createZodDto(
  z.object({
    party: z.enum(["seller", "buyer", "both"]).default("both"),
    reason: z.string().trim().max(500).optional(),
  }),
) {}

/**
 * No controller-level `@UseGuards(...)` here (deliberately, since a recent
 * pass added the public API): the two representative "call our API to
 * create/list invoices programmatically" endpoints below (`list`,
 * `createDraft`) accept EITHER a dashboard/AI-service JWT OR an `sk_live_...`
 * API key via `CombinedAuthGuard`, while the rest of the controller stays
 * JWT-only via plain `JwtAuthGuard` — see combined-auth.guard.ts's doc
 * comment for the OR-composition mechanics, and
 * api-key-or-jwt-tenant-context.middleware.ts (registered in
 * AppModule.configure() for this controller specifically) for how tenant
 * context gets resolved for an API-key request before any guard here runs.
 */
@ApiTags("invoices")
@ApiBearerAuth()
@Controller("v1/invoices")
@UseInterceptors(ApiKeySecretsInterceptor)
export class InvoicesController {
  constructor(
    private readonly invoicesService: InvoicesService,
    private readonly attachmentsService: InvoiceAttachmentsService,
    private readonly importService: InvoiceImportService,
    private readonly buyerDetails: BuyerDetailsService,
    private readonly orderInvoices: OrderInvoicesService,
  ) {}

  /**
   * The history entry for a member taking the file. Called after the file
   * rendered, so a refused export is not logged. The AI service's token has
   * no users row behind it, so its entries are matched without a user.
   */
  private logDownload(req: TenantScopedRequest, id: string, format: DownloadFormat) {
    const user = req.user!;
    return recordInvoiceDownload(req.tenantDb!, user.tenantId, id, format, {
      action: "downloaded",
      userId: user.role === "service" ? null : user.id,
    });
  }

  @Get()
  @UseGuards(CombinedAuthGuard)
  @ApiOperation({
    summary: "List invoices for the current tenant",
    description:
      "Accepts either a dashboard JWT or a public-API key (Authorization: Bearer sk_live_...). " +
      "Each row carries contactName and computed totals. Filters: ?type=invoice|proforma|credit_note|quote, " +
      "?status=draft|issued|paid|cancelled|overdue, ?contact_id=, ?q= (number, customer, VS, order number), " +
      "?date_field=issue|due|paid|taxable|sent|created &from= &to=, ?source=, ?language=, ?vat_rate=, ?paid_state=, " +
      "?overdue_days=, ?reminded=, ?attachments=, ?item= and more (see ListInvoicesQuery).",
  })
  async list(@Req() req: TenantScopedRequest, @Query() query: Record<string, string>) {
    const parsed = listInvoicesQuerySchema.parse(query);
    // Who gets which invoice is "Po zdanění" data: only those who see the split can filter by it.
    const sees = await seesSplit(req);
    const partner = sees ? parsed.partner : undefined;
    const rows = await this.invoicesService.list(req.tenantDb!, { ...parsed, partner }, req.user!.tenantId);
    return rows.map((row) => withoutSplit(maskLockedRow(row, req.user!), sees));
  }

  // Declared before `:id` so the literal path is never captured as an id.
  @Get("custom-field-options")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Custom fields with a short list of values, for the list filter" })
  customFieldOptions(@Req() req: TenantScopedRequest) {
    return this.invoicesService.customFieldOptions(req.tenantDb!);
  }

  /** The PDF's two fonts, for the browser that draws a sealed invoice itself. */
  @Get("pdf-fonts/:weight")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "DejaVu Sans, Serif or Sans Mono (`family`) (regular | bold) used by the invoice PDF" })
  pdfFont(@Param("weight") weight: string, @Query("script") script: string | undefined, @Query("family") family: string | undefined, @Res() res: Response): void {
    const file = pdfFontFile(weight, script, family);
    if (!file) throw new NotFoundException("font_not_found");
    res.set({ "Content-Type": file.type, "Cache-Control": "private, max-age=604800, immutable", "X-Content-Type-Options": "nosniff" });
    res.sendFile(file.path);
  }

  @Get("item-suggestions")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Line-item typeahead from this tenant's previous invoices" })
  itemSuggestions(@Req() req: TenantScopedRequest, @Query("q") q = "", @Query("recent") recent?: string) {
    if (recent === "1") return this.invoicesService.recentItemSuggestions(req.tenantDb!);
    return this.invoicesService.itemSuggestions(req.tenantDb!, q);
  }

  @Get("exchange-rate")
  @UseGuards(CombinedAuthGuard)
  @ApiOperation({
    summary:
      "Official rate in the company's home currency (ČNB in CZK, ECB in EUR, the home country's official list otherwise, else an ECB cross rate) per 1 unit of ?currency=USD&date=YYYY-MM-DD; rate is null when unavailable",
  })
  async exchangeRate(@Req() req: TenantScopedRequest, @Query("currency") currency = "", @Query("date") date?: string) {
    if (!/^[A-Za-z]{3}$/.test(currency)) throw new BadRequestException("currency must be a 3-letter code");
    const day = rateDay(date);
    const home = await tenantHomeCurrency(req.tenantDb!, req.user!.tenantId);
    return { currency: currency.toUpperCase(), home, rate: await getHomeRate(home, currency, day) };
  }

  @Post()
  @UseGuards(CombinedAuthGuard)
  @RequireActiveSubscription()
  @ApiOperation({
    summary: "Create a draft document (invoice, proforma, credit note or quote; status=draft, no number yet)",
    description:
      "Accepts either a dashboard JWT or a public-API key. A member issues the draft in the dashboard " +
      "(POST /:id/issue is not open to API keys). " +
      "With an Idempotency-Key header a retry returns the draft the first request created.",
  })
  create(@Req() req: TenantScopedRequest, @Body() dto: CreateInvoiceDto, @Headers("idempotency-key") idempotencyKey?: string) {
    return this.invoicesService.create(
      req.tenantDb!,
      req.user!.tenantId,
      dto,
      req.user!.email ? "manual" : "api",
      parseIdempotencyKey(idempotencyKey),
    );
  }

  @Post("from-order")
  @UseGuards(CombinedAuthGuard)
  @RequireActiveSubscription()
  @ApiOperation({
    summary: "Create the invoice for a platform's order (API keys and connected apps only)",
    description:
      "One invoice per order id and key or app: a repeated call returns the first invoice (replayed: true). " +
      "With issue: true the invoice is issued right away when the token has the invoices:issue_orders scope, " +
      "the company switched order issuing on in Settings and the order fits its daily and amount limits. " +
      "Otherwise it waits as a draft for review and draft_reason says why; that is a 201, not an error.",
  })
  fromOrder(@Req() req: TenantScopedRequest, @Body() dto: FromOrderDto) {
    return this.orderInvoices.createFromOrder(req.tenantDb!, req.user!, dto);
  }

  // Declared before ":id/duplicate" so "latest" never reaches the UUID pipe.
  @Get("sealed/open")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Issued documents with sealed amounts still waiting for payment, for bank matching in the browser" })
  openSealed(@Req() req: TenantScopedRequest) {
    return this.invoicesService.openSealedDocuments(req.tenantDb!);
  }

  @Get("sealed/card-payments")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Card payments of documents with sealed amounts that wait for the browser to seal them" })
  cardPaymentsToSealAll(@Req() req: TenantScopedRequest) {
    return this.invoicesService.cardPaymentsToSeal(req.tenantDb!);
  }

  @Get("latest/duplicate")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "The most recent invoice (no credit notes) as a template for a new draft" })
  latestDuplicateTemplate(@Req() req: TenantScopedRequest) {
    return this.invoicesService.latestDuplicateTemplate(req.tenantDb!);
  }

  @Get(":id/duplicate")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "An invoice's customer, currency, term and items as a template for a new draft" })
  async duplicateTemplate(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string) {
    await assertInvoiceOpen(req.tenantDb!, id, req.user!);
    return this.invoicesService.duplicateTemplate(req.tenantDb!, id);
  }

  @Get(":id/detail")
  @UseGuards(CombinedAuthGuard)
  @ApiOperation({ summary: "Invoice with customer, line items, VAT recapitulation and linked documents" })
  async detail(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string) {
    await assertInvoiceOpen(req.tenantDb!, id, req.user!);
    return this.invoicesService.detail(req.tenantDb!, id);
  }

  @Get(":id")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Get an invoice by id" })
  async findOne(@Req() req: TenantScopedRequest, @Param("id") id: string) {
    await assertInvoiceOpen(req.tenantDb!, id, req.user!);
    return withoutSplit(await this.invoicesService.findOne(req.tenantDb!, id), await seesSplit(req));
  }

  @Patch(":id")
  @UseGuards(CombinedAuthGuard)
  @ApiOperation({ summary: "Edit a draft (line_items, when sent, replaces all items)" })
  async update(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() dto: UpdateInvoiceDto) {
    // Without edit_reason the service accepts drafts only, so this keeps keys off issued documents.
    if (dto.edit_reason?.trim()) refuseApiKey(req.user);
    await assertInvoiceOpen(req.tenantDb!, id, req.user!);
    return this.invoicesService.update(req.tenantDb!, req.user!.tenantId, id, dto);
  }

  @Delete(":id")
  @UseGuards(CombinedAuthGuard)
  @ApiKeyRefused()
  @ApiOperation({ summary: "Delete an unissued draft" })
  remove(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string) {
    refuseApiKey(req.user);
    assertMayDo(req.user, "invoices.cancel");
    return this.invoicesService.remove(req.tenantDb!, id);
  }

  @Post("import")
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_IMPORT_CSV_BYTES } }))
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      properties: {
        file: { type: "string", format: "binary" },
        mapping: { type: "string", description: "JSON array, one import field (or null = ignore) per column; default = guessed from the header" },
        adoptNumbering: { type: "string", enum: ["1", "0"], description: "Switch the number pattern to the one the imported numbers use" },
      },
      required: ["file"],
    },
  })
  @ApiOperation({
    summary: "Import invoice history from another system (CSV or .xlsx; ?dryRun=1 only previews)",
    description:
      "The preview detects the source tool by its columns and lists how each column is read; mappingRequired lists required fields no column maps to. " +
      "Rows are matched by invoice number (several rows = several line items); existing numbers are skipped. " +
      "Imported invoices are issued as-is with source=import: nothing is sent and no reminders go out.",
  })
  importCsv(
    @Req() req: TenantScopedRequest,
    @Query("dryRun") dryRun?: string,
    @UploadedFile() file?: { buffer: Buffer },
    @Body() body?: Record<string, unknown>,
  ) {
    if (!file) throw new BadRequestException({ error: "no_file" });
    // Bulk history rewrites the books' past: owner/admin only, even for members with invoice write access.
    if (req.user!.role !== "owner" && req.user!.role !== "admin") throw new ForbiddenException({ error: "forbidden" });
    const fields = fileImportFieldsSchema.safeParse(body ?? {});
    if (!fields.success) throw new BadRequestException({ error: "invalid_mapping" });
    return this.importService.importCsv(req.tenantDb!, req.user!.tenantId, file.buffer, dryRun === "1" || dryRun === "true", {
      mapping: fields.data.mapping,
      adoptNumbering: fields.data.adoptNumbering === "1" || fields.data.adoptNumbering === "true",
    });
  }

  @Post("import/bitfaktura")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: "Import invoice history straight from a BitFaktura / InvoiceOcean account (dryRun only previews)",
    description: "The API token is used for this request's read-only calls and is never stored. Same rules as the CSV import.",
  })
  importBitfaktura(@Req() req: TenantScopedRequest, @Body() dto: BitfakturaImportDto) {
    if (req.user!.role !== "owner" && req.user!.role !== "admin") throw new ForbiddenException({ error: "forbidden" });
    return this.importService.importFromBitfaktura(req.tenantDb!, req.user!.tenantId, dto.account, dto.apiToken, dto.dryRun ?? false, undefined, dto.sellerIco);
  }

  @Post("import/fakturoid")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: "Import invoice history straight from a Fakturoid account over API v3 (dryRun only previews)",
    description:
      "The Client ID and secret (Fakturoid Settings → User account) are used for this request only and never stored. " +
      "Apart from the OAuth token request only GETs are sent. Same rules as the CSV import.",
  })
  importFakturoid(@Req() req: TenantScopedRequest, @Body() dto: FakturoidImportDto) {
    if (req.user!.role !== "owner" && req.user!.role !== "admin") throw new ForbiddenException({ error: "forbidden" });
    return this.importService.importFromFakturoid(
      req.tenantDb!,
      req.user!.tenantId,
      { clientId: dto.clientId, clientSecret: dto.clientSecret, account: dto.account || undefined },
      dto.dryRun ?? false,
      undefined,
      dto.sellerIco,
    );
  }

  @Post("import/guest")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: "Bring the invoices made as a guest on /create-invoice into the account as issued history",
    description:
      "Sent once right after signup from the browser that kept them. Numbers already in the account are skipped, " +
      "customers become contacts, empty company details are filled from the newest supplier block and numbering continues after the last guest number.",
  })
  importGuest(@Req() req: TenantScopedRequest, @Body() dto: GuestImportDto) {
    if (req.user!.role !== "owner" && req.user!.role !== "admin") throw new ForbiddenException({ error: "forbidden" });
    return this.importService.importFromGuest(req.tenantDb!, req.user!.tenantId, dto.invoices);
  }

  @Patch(":id/lock")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: "Lock or unlock an invoice (owner/admin)",
    description:
      "A locked invoice still counts in lists, totals and exports, but its detail and documents need a fresh " +
      "re-auth. Unlocking needs one too (423 invoice_locked otherwise).",
  })
  setLock(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() dto: SetInvoiceLockDto) {
    return this.invoicesService.setLock(req.tenantDb!, id, dto.locked, req.user!);
  }

  @Patch(":id/access-lock")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: "Lock who sees an invoice (level: private | admin | accountant | null)",
    description:
      "A locked invoice, with its items, attachments and matched payments, is seen only by the lock's holder, the " +
      "company owner and the roles the level lets in (admin: admins; accountant: everyone but viewers). Set by its " +
      "creator or an admin, then changed only by the holder or the company owner (403 visibility_owner_only). " +
      "Widening needs a step-up. Audited.",
  })
  setAccessLock(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() dto: SetAccessLockDto) {
    return this.invoicesService.setAccessLock(req.tenantDb!, id, dto.level, req.user!);
  }

  @Post(":id/mark-paid")
  @UseGuards(CombinedAuthGuard)
  @ApiOperation({
    summary:
      "Record a payment: in full, or a partial { amount } (optional { paid_at }, { fee } kept by the payment provider in the invoice currency, { received_czk } actually credited)",
  })
  markPaid(
    @Req() req: TenantScopedRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: { paid_at?: string; amount?: number; fee?: number; received_czk?: number } = {},
  ) {
    const paidAt = body?.paid_at ? new Date(body.paid_at) : undefined;
    const amount = body?.amount == null ? undefined : Number(body.amount);
    if (amount !== undefined && !(amount > 0 && amount < 1e9)) throw new BadRequestException("Invalid amount");
    const fee = body?.fee == null ? undefined : Number(body.fee);
    if (fee !== undefined && !(fee >= 0 && fee < 1e9)) throw new BadRequestException("Invalid fee");
    const receivedCzk = body?.received_czk == null ? undefined : Number(body.received_czk);
    if (receivedCzk !== undefined && !(receivedCzk > 0 && receivedCzk < 1e11)) throw new BadRequestException("Invalid received_czk");
    return this.invoicesService.markPaid(req.tenantDb!, id, paidAt && !isNaN(paidAt.getTime()) ? paidAt : undefined, amount, { fee, receivedCzk }, { eet: true });
  }

  @Get(":id/sealed-payments")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Payments of a document with sealed amounts (the sums are envelopes the browser opens)" })
  listSealedPayments(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.invoicesService.listSealedPayments(req.tenantDb!, id);
  }

  @Post(":id/sealed-payments")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: "Record a payment of a document with sealed amounts",
    description:
      "The sum, fee and home-currency proceeds come sealed under the document key; `state` is what the browser " +
      "computed from the opened total. An optional bank transaction is linked like a manual match. 409 amounts_plain " +
      "for a readable document (use mark-paid), 400 document_key_mismatch for an envelope of another document.",
  })
  addSealedPayment(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() dto: AddSealedPaymentDto) {
    const paidAt = new Date(`${dto.paid_at}T00:00:00Z`);
    if (isNaN(paidAt.getTime())) throw new BadRequestException("Invalid paid_at");
    return this.invoicesService.addSealedPayment(req.tenantDb!, req.user!.tenantId, req.user!.id ?? null, id, {
      encAmount: dto.enc_amount,
      paidAt,
      bankTransactionId: dto.bank_transaction_id ?? null,
      verdict: dto.state,
    });
  }

  @Delete(":id/sealed-payments/:paymentId")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Remove a payment of a document with sealed amounts; `state` is the browser's verdict without it" })
  deleteSealedPayment(
    @Req() req: TenantScopedRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("paymentId", ParseUUIDPipe) paymentId: string,
    @Query() dto: DeleteSealedPaymentDto,
  ) {
    return this.invoicesService.deleteSealedPayment(req.tenantDb!, id, paymentId, dto.state);
  }

  @Get(":id/card-payments/to-seal")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Card payments of this sealed document that wait for the browser to seal them" })
  cardPaymentsToSeal(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.invoicesService.cardPaymentsToSeal(req.tenantDb!, id);
  }

  @Post(":id/card-payments/:cardPaymentId/seal")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: "Seal a card payment of a document with sealed amounts",
    description:
      "The browser seals the card payment's amount and fee under the document key; the server stores it as a sealed " +
      "payment and drops the plain numbers. A repeat returns the payment sealed the first time. 400 " +
      "document_key_mismatch for an envelope of another document, 409 card_payment_not_pending when there is nothing to seal.",
  })
  sealCardPayment(
    @Req() req: TenantScopedRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("cardPaymentId", ParseUUIDPipe) cardPaymentId: string,
    @Body() dto: SealCardPaymentDto,
  ) {
    return this.invoicesService.sealCardPayment(req.tenantDb!, req.user!.tenantId, req.user!.id ?? null, id, cardPaymentId, dto.enc_amount);
  }

  @Put(":id/card-amount")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: "Allow card payment of a document with sealed amounts",
    description:
      "Stores the amount to charge in plain for this one document, so the client portal can start a Stripe " +
      "Checkout. The user opts into it explicitly; null switches it off. Any later payment clears it.",
  })
  setCardAmount(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() dto: CardAmountDto) {
    return this.invoicesService.setCardAmount(req.tenantDb!, id, dto.amount);
  }

  @Post(":id/mark-unpaid")
  @UseGuards(CombinedAuthGuard)
  @ApiOperation({ summary: "Undo a payment" })
  markUnpaid(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.invoicesService.markUnpaid(req.tenantDb!, id, { eet: true });
  }

  @Post(":id/public-link/rotate")
  @UseGuards(CombinedAuthGuard)
  @ApiKeyRefused()
  @ApiOperation({ summary: "Issue a new secret client link for the document (the old link stops working)" })
  rotatePublicLink(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string) {
    refuseApiKey(req.user);
    assertMayDo(req.user, "invoices.send");
    return this.invoicesService.rotatePublicToken(req.tenantDb!, id);
  }

  @Patch(":id/public-link")
  @UseGuards(CombinedAuthGuard)
  @ApiKeyRefused()
  @ApiOperation({ summary: "Set or clear the custom readable name in front of the client link's key (cosmetic; the key stays the secret)" })
  setPublicSlug(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() dto: PublicSlugDto) {
    refuseApiKey(req.user);
    assertMayDo(req.user, "invoices.send");
    return this.invoicesService.setPublicSlug(req.tenantDb!, id, dto.slug);
  }

  @Post(":id/buyer-details-request")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: "Send a draft to the customer to fill in their own billing details",
    description:
      "Creates a new secret link (/d/:token; an older one stops working) and optionally e-mails it. " +
      "Only drafts. With autoIssue the draft is issued and sent once the customer submits, " +
      "unless their details differ from a saved contact.",
  })
  requestBuyerDetails(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    const parsed = buyerDetailsRequestSchema.safeParse(body ?? {});
    if (!parsed.success) throw new BadRequestException("Invalid e-mail address");
    assertMayDo(req.user, "invoices.send");
    // The customer's submit then issues the draft with no one clicking Issue.
    if (parsed.data.autoIssue) assertMayDo(req.user, "invoices.issue");
    return this.buyerDetails.request(req.tenantDb!, req.user!.tenantId, req.user!.id, id, {
      email: parsed.data.email || null,
      autoIssue: parsed.data.autoIssue,
      required: parsed.data.required,
      saveAsDefault: parsed.data.saveAsDefault,
    });
  }

  @Post(":id/buyer-details-pending")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: "Attach the encrypted contact a member's browser made from the customer's own details (Důvěrný režim)",
    description: "Only while the draft's answer waits to be encrypted (mode pending_seal); the contact must already be encrypted.",
  })
  resolveBuyerDetailsPending(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    const parsed = z.object({ contactId: z.string().uuid() }).safeParse(body ?? {});
    if (!parsed.success) throw new BadRequestException("Invalid contact");
    assertMayDo(req.user, "invoices.send");
    return this.buyerDetails.resolvePending(req.tenantDb!, req.user!.tenantId, id, parsed.data.contactId);
  }

  @Delete(":id/buyer-details-request")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Close the buyer-details link of a draft (it stops working at once)" })
  cancelBuyerDetails(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string) {
    assertMayDo(req.user, "invoices.send");
    return this.buyerDetails.cancel(req.tenantDb!, req.user!.tenantId, id);
  }

  @Post(":id/cancel")
  @UseGuards(CombinedAuthGuard)
  @ApiKeyRefused()
  @ApiOperation({ summary: "Cancel (storno) an issued document; its number stays used" })
  cancel(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string) {
    refuseApiKey(req.user);
    assertMayDo(req.user, "invoices.cancel");
    return this.invoicesService.cancel(req.tenantDb!, id);
  }

  @Post(":id/refresh-parties")
  @UseGuards(CombinedAuthGuard)
  @ApiKeyRefused()
  @ApiOperation({
    summary: "Replace an issued document's supplier/buyer snapshot with the current details",
    description:
      "Issued documents keep the supplier and buyer as they were on the issue date. " +
      "This explicit, audit-logged action re-takes them from today's company settings / contact.",
  })
  refreshParties(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() dto: RefreshPartiesDto) {
    refuseApiKey(req.user);
    assertMayDo(req.user, "invoices.issue");
    return this.invoicesService.refreshPartySnapshot(req.tenantDb!, req.user!.tenantId, id, dto.party, dto.reason);
  }

  @Post(":id/convert")
  @UseGuards(CombinedAuthGuard)
  @RequireActiveSubscription()
  @ApiOperation({
    summary: "New draft from this document: quote→invoice/proforma, proforma→final invoice, invoice→credit note",
  })
  convert(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() dto: ConvertInvoiceDto) {
    const sealed = dto.enc_amounts && dto.item_enc_amounts ? { encAmounts: dto.enc_amounts, items: dto.item_enc_amounts } : undefined;
    return this.invoicesService.convert(req.tenantDb!, req.user!.tenantId, id, dto.to, sealed);
  }

  /**
   * The contract the AI microservice depends on (blueprint §6 step 8).
   * Always creates `status = pending_review`; never allocates an invoice
   * number; never auto-finalizes (blueprint §6, §9). See the DTO's doc
   * comment for the wire-format deviation from this module's original
   * brief, made to match the already-implemented `apps/ai-service` caller.
   *
   * Auth: accepts a dashboard/AI-service JWT OR a public-API key
   * (`CombinedAuthGuard`) — architecturally just another authenticated REST
   * client, same role as the dashboard frontend (blueprint §3) or a
   * third-party integration.
   *
   * Plan-gated (blueprint §5): the representative endpoint
   * `@RequireActiveSubscription()` is wired up on — see
   * `SubscriptionActiveGuard` for what it does and does not enforce.
   */
  @Post("drafts")
  @UseGuards(CombinedAuthGuard)
  @RequireActiveSubscription()
  @ApiOperation({
    summary: "Create an invoice draft that waits for review (status pending_review)",
    description:
      "The simpler draft body the voice-to-invoice service uses; tenant_id must be the key's own company. " +
      "Always creates status=pending_review, never allocates an invoice number and never issues.",
  })
  createDraft(@Req() req: TenantScopedRequest, @Body() dto: CreateInvoiceDraftDto) {
    // tenantId comes from the same body field the tenant-context layer used
    // to resolve `req.tenantDb`'s SET LOCAL value (dto.tenant_id) — see
    // TenantContextMiddleware.handleServiceRequest (JWT/AI-service path) or
    // ApiKeyOrJwtTenantContextMiddleware.handleApiKeyRequest (API-key path).
    // RLS's WITH CHECK policy rejects the insert outright if these two ever
    // disagreed.
    return this.invoicesService.createDraft(req.tenantDb!, dto.tenant_id, dto);
  }

  /**
   * A voice note recorded in the dashboard, usually without a connection and
   * sent from the offline queue later (docs/offline-drafts-plan.md). JWT
   * only: it runs on the member's company AI mode, like the form's AI
   * fill-in. Always a `pending_review` draft, never issued.
   */
  @Post("voice-drafts")
  @UseGuards(JwtAuthGuard)
  @RequireActiveSubscription()
  @UseInterceptors(FileInterceptor("audio", { limits: { fileSize: MAX_VOICE_NOTE_BYTES } }))
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      properties: { audio: { type: "string", format: "binary" }, language: { type: "string", enum: [...VOICE_LANGUAGES] } },
      required: ["audio"],
    },
  })
  @ApiOperation({
    summary: "Voice note -> transcribed invoice draft for review (status=pending_review)",
    description:
      "WebM/Ogg/MP4/MP3/WAV up to 5 MB, multipart field \"audio\". " +
      "With an Idempotency-Key header a retry returns the draft the first request created.",
  })
  createVoiceDraft(
    @Req() req: TenantScopedRequest,
    @UploadedFile() file: { mimetype: string; size: number; buffer: Buffer } | undefined,
    @Body("language") language: string | undefined,
    @Headers("idempotency-key") idempotencyKey?: string,
  ) {
    if (!file || file.size === 0) throw new BadRequestException({ error: "no_file" });
    const mimeType = voiceNoteType(file.mimetype);
    if (!mimeType) throw new BadRequestException({ error: "unsupported_file_type" });
    return this.invoicesService.createVoiceDraft(
      req.tenantDb!,
      req.user!.tenantId,
      { buffer: file.buffer, mimeType, language: voiceLanguage(language) },
      parseIdempotencyKey(idempotencyKey),
    );
  }

  /**
   * Emails the invoice to its contact via `EmailService.sendInvoiceEmail`
   * and stamps `sent_at`. Loads the invoice/contact through the normal
   * RLS-scoped `req.tenantDb` — NOT the public `get_public_invoice_view`
   * SECURITY DEFINER function, which exists only for the no-auth
   * client-portal view (`drizzle/rls-policies.sql`).
   */
  @Post(":id/send")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: "Email an invoice to its contact",
    description:
      "Loads the invoice and its contact via the caller's RLS-scoped tenant context, " +
      "sends the invoice email via Resend (EmailService), and sets sent_at. Fails with " +
      "400 if the invoice has no contact, or the contact has no email on file.",
  })
  async send(@Req() req: TenantScopedRequest, @Param("id") id: string) {
    assertMayDo(req.user, "invoices.send");
    await assertInvoiceOpen(req.tenantDb!, id, req.user!);
    return this.invoicesService.sendInvoice(req.tenantDb!, id, req.user!.tenantId, req.user!.id);
  }

  /**
   * Důvěrný režim: sends the invoice with files the browser made or decrypted
   * for this one e-mail: a sealed invoice's PDF/ISDOC and decrypted
   * attachments, in one request. The dialog says they pass through the server
   * once; they are delivered from memory and never stored or logged.
   */
  @Post(":id/send-with-files")
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: "pdf", maxCount: 1 },
        { name: "isdoc", maxCount: 1 },
        { name: "files", maxCount: MAX_ATTACHMENTS_PER_INVOICE },
      ],
      { limits: { fileSize: MAX_ONE_TIME_FILE_BYTES, files: MAX_ONE_TIME_FILES, fields: 0, parts: MAX_ONE_TIME_FILES } },
    ),
  )
  @ApiConsumes("multipart/form-data")
  @ApiOperation({ summary: "Email an invoice with browser-made PDF/ISDOC and decrypted attachments, sent once and not stored" })
  async sendWithFiles(
    @Req() req: TenantScopedRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @UploadedFiles() parts?: { pdf?: UploadedPart[]; isdoc?: UploadedPart[]; files?: UploadedFileLike[] },
  ) {
    assertMayDo(req.user, "invoices.send");
    await assertInvoiceOpen(req.tenantDb!, id, req.user!);
    return this.invoicesService.sendInvoice(req.tenantDb!, id, req.user!.tenantId, req.user!.id, sealedSendFiles(parts));
  }

  @Post(":id/remind")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: "Email a payment reminder for an issued invoice",
    description: "Sends the overdue-payment reminder now and bumps reminder_count / last_reminder_sent_at.",
  })
  remind(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string) {
    assertMayDo(req.user, "invoices.send");
    return this.invoicesService.sendReminder(req.tenantDb!, id, req.user!.tenantId);
  }

  @Post(":id/issue")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: "Issue a reviewed draft",
    description:
      "The legal moment of responsibility transfer (§9): allocates the sequential " +
      "invoice number (invoice_number_sequences, race-safe under concurrent issuance), " +
      "sets issued_by_user_id/issued_at (and ai_draft_reviewed_at for AI-sourced drafts), " +
      "and flips status -> issued. Rejects (400) an invoice that's already " +
      "issued/paid/cancelled, or that has no contact/due date/line items yet. Does NOT " +
      "persist a PDF/ISDOC copy – see GET .../pdf and .../isdoc, which render both " +
      "on demand from the now-issued invoice's data.",
  })
  issue(@Req() req: TenantScopedRequest, @Param("id") id: string) {
    assertMayDo(req.user, "invoices.issue");
    return this.invoicesService.issue(req.tenantDb!, req.user!.tenantId, id, req.user!.id);
  }

  /**
   * Regenerates the PDF on demand (see `InvoicesService.issue`'s doc
   * comment for why this backend never persists a rendered copy) — always
   * reflects the invoice's current stored data, so it can never drift out
   * of sync with a stale cached file.
   */
  // --- Attachments (sent with the invoice email / listed in the client portal) ---

  @Get(":id/attachments")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "List an invoice's attachments (without file contents)" })
  async listAttachments(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string) {
    await assertInvoiceOpen(req.tenantDb!, id, req.user!);
    return this.attachmentsService.list(req.tenantDb!, id);
  }

  @Post(":id/attachments")
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: encryptedLimit(MAX_ATTACHMENT_BYTES) } }))
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      properties: {
        file: { type: "string", format: "binary" },
        enc_meta: { type: "string", description: "Důvěrný režim: the sealed file key, name and type; the file is then ciphertext" },
      },
      required: ["file"],
    },
  })
  @ApiOperation({ summary: "Attach a file (PDF, image, Office, CSV/XML/TXT; ≤ 5 MB, ≤ 10 per invoice), plain or encrypted in the browser" })
  addAttachment(
    @Req() req: TenantScopedRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @UploadedFile() file?: { buffer: Buffer; size: number; mimetype: string; originalname: string },
    @Body("enc_meta") encMeta?: unknown,
  ) {
    if (!file) throw new BadRequestException({ error: "no_file" });
    return this.attachmentsService.add(req.tenantDb!, req.user!.tenantId, id, file, encMeta);
  }

  @Patch(":id/attachments/:attachmentId")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Toggle send_with_email / show_in_portal" })
  updateAttachment(
    @Req() req: TenantScopedRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("attachmentId", ParseUUIDPipe) attachmentId: string,
    @Body() body: { send_with_email?: unknown; show_in_portal?: unknown },
  ) {
    return this.attachmentsService.update(req.tenantDb!, id, attachmentId, {
      sendWithEmail: typeof body?.send_with_email === "boolean" ? body.send_with_email : undefined,
      showInPortal: typeof body?.show_in_portal === "boolean" ? body.show_in_portal : undefined,
    });
  }

  @Delete(":id/attachments/:attachmentId")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Remove an attachment" })
  removeAttachment(
    @Req() req: TenantScopedRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("attachmentId", ParseUUIDPipe) attachmentId: string,
  ) {
    return this.attachmentsService.remove(req.tenantDb!, id, attachmentId);
  }

  @Get(":id/attachments/:attachmentId")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Download an attachment" })
  async downloadAttachment(
    @Req() req: TenantScopedRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("attachmentId", ParseUUIDPipe) attachmentId: string,
    @Res() res: Response,
  ): Promise<void> {
    await assertInvoiceOpen(req.tenantDb!, id, req.user!);
    const file = await this.attachmentsService.download(req.tenantDb!, id, attachmentId);
    res.set({
      "Content-Type": file.mime,
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
      "X-Content-Type-Options": "nosniff",
    });
    res.send(file.content);
  }

  @Get(":id/pdf")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: "Download an issued invoice as PDF",
    description:
      "Renders the PDF on demand from the invoice's current data (never a stored copy). " +
      "400 if the invoice hasn't been issued yet (no invoice number allocated).",
  })
  async downloadPdf(
    @Req() req: TenantScopedRequest,
    @Param("id") id: string,
    @Res() res: Response,
  ): Promise<void> {
    await assertInvoiceOpen(req.tenantDb!, id, req.user!);
    const pdf = await this.invoicesService.generateInvoicePdfFile(req.tenantDb!, req.user!.tenantId, id);
    await this.logDownload(req, id, "PDF");
    res.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${pdf.filename}"`,
    });
    res.send(pdf.content);
  }

  /** Důvěrný režim: the PDF's content with sealed texts as envelopes, for the browser to draw. */
  @Get(":id/pdf-model")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "The invoice PDF's layout data, sealed texts left encrypted" })
  async pdfModel(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string, @Query("download") download?: string) {
    await assertInvoiceOpen(req.tenantDb!, id, req.user!);
    const model = await this.invoicesService.invoicePdfModel(req.tenantDb!, req.user!.tenantId, id);
    // The browser also draws the PDF to attach it to an e-mail; only the save is a download.
    if (download === "1") await this.logDownload(req, id, "PDF");
    return model;
  }

  /** Důvěrný režim: the UBL input with sealed item texts left encrypted. */
  @Get(":id/ubl-input")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "The UBL export's input, sealed texts left encrypted" })
  async ublInput(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string, @Query("download") download?: string) {
    await assertInvoiceOpen(req.tenantDb!, id, req.user!);
    const input = await this.invoicesService.invoiceUblInput(req.tenantDb!, req.user!.tenantId, id);
    if (download === "1") await this.logDownload(req, id, "UBL");
    return input;
  }

  /** Důvěrný režim: the ISDOC input with sealed item texts left encrypted. */
  @Get(":id/isdoc-input")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "The ISDOC export's input, sealed texts left encrypted" })
  async isdocInput(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string, @Query("download") download?: string) {
    await assertInvoiceOpen(req.tenantDb!, id, req.user!);
    const input = await this.invoicesService.invoiceIsdocInput(req.tenantDb!, req.user!.tenantId, id);
    if (download === "1") await this.logDownload(req, id, "ISDOC");
    return input;
  }

  /**
   * Regenerates the ISDOC 6.0.2 XML on demand — same rationale as
   * `downloadPdf` above.
   */
  @Get(":id/isdoc")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: "Download an issued invoice as ISDOC XML",
    description:
      "Renders the ISDOC XML on demand from the invoice's current data (never a stored " +
      "copy) via @faktur/cz-compliance's generateIsdocXml. 400 if the invoice hasn't been " +
      "issued yet.",
  })
  async downloadIsdoc(
    @Req() req: TenantScopedRequest,
    @Param("id") id: string,
    @Res() res: Response,
  ): Promise<void> {
    await assertInvoiceOpen(req.tenantDb!, id, req.user!);
    const xml = await this.invoicesService.generateInvoiceIsdoc(req.tenantDb!, req.user!.tenantId, id);
    await this.logDownload(req, id, "ISDOC");
    res.set({
      "Content-Type": "application/xml",
      "Content-Disposition": `inline; filename="invoice-${id}.isdoc.xml"`,
    });
    res.send(xml);
  }

  @Get(":id/check")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: "Check a document (draft or issued) for missing mandatory content",
    description:
      "CZ §29 ZDPH / §435 OZ (SK §74 ZoDPH) fields with `scheme: \"law\"`, plus Peppol BIS 3.0 rules " +
      "(`scheme: \"peppol\"`) for an issued invoice to a foreign buyer.",
  })
  async check(@Req() req: TenantScopedRequest, @Param("id") id: string) {
    await assertInvoiceOpen(req.tenantDb!, id, req.user!);
    return this.invoicesService.checkInvoice(req.tenantDb!, req.user!.tenantId, id);
  }

  @Get(":id/ubl/check")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: "Check an issued invoice against the data-dependent Peppol BIS 3.0 rules before sending it",
    description: "Returns `{ issues: [{ rule, field, code, severity }] }`; an empty list means nothing was found.",
  })
  async checkUbl(@Req() req: TenantScopedRequest, @Param("id") id: string) {
    await assertInvoiceOpen(req.tenantDb!, id, req.user!);
    return this.invoicesService.checkInvoiceUbl(req.tenantDb!, req.user!.tenantId, id);
  }

  /** Peppol BIS Billing 3.0 (UBL 2.1) XML, rendered on demand like the ISDOC above. */
  @Get(":id/ubl")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: "Download an issued invoice as UBL 2.1 (Peppol BIS Billing 3.0) XML",
    description:
      "EN 16931 e-invoice for the Slovak e-invoicing mandate from 1 January 2027 and other " +
      "Peppol recipients. 400 if the invoice hasn't been issued yet or isn't a plain invoice " +
      "(`ubl_invoice_only`).",
  })
  async downloadUbl(
    @Req() req: TenantScopedRequest,
    @Param("id") id: string,
    @Res() res: Response,
  ): Promise<void> {
    await assertInvoiceOpen(req.tenantDb!, id, req.user!);
    const xml = await this.invoicesService.generateInvoiceUbl(req.tenantDb!, req.user!.tenantId, id);
    await this.logDownload(req, id, "UBL");
    res.set({
      "Content-Type": "application/xml",
      "Content-Disposition": `inline; filename="invoice-${id}.ubl.xml"`,
    });
    res.send(xml);
  }

  /** KSeF FA(3) XML for a Polish company to upload itself; rendered on demand like the UBL above. */
  @Get(":id/ksef")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: "Download an issued invoice as KSeF FA(3) XML (Poland)",
    description:
      "The structured invoice FA(3) the company uploads itself in the Ministry of Finance's " +
      "Aplikacja Podatnika KSeF. Billanta does not send it. `ksef_number` (optional) is the KSeF " +
      "number of the invoice a credit note corrects. 400 `ksef_poland_only` for a company whose " +
      "tax country is not PL, `ksef_invoice_only` for proformas and quotes, and the generator's " +
      "codes (`ksef_seller_nip_invalid`, `ksef_vat_rate_unsupported`, `ksef_exchange_rate_missing`, " +
      "`ksef_corrected_invoice_missing`, `ksef_number_invalid`).",
  })
  async downloadKsef(
    @Req() req: TenantScopedRequest,
    @Param("id") id: string,
    @Query("ksef_number") ksefNumber: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    await assertInvoiceOpen(req.tenantDb!, id, req.user!);
    const file = await this.invoicesService.generateInvoiceKsef(req.tenantDb!, req.user!.tenantId, id, ksefNumber?.trim() || undefined);
    await this.logDownload(req, id, "KSeF");
    res.set({
      "Content-Type": "application/xml",
      "Content-Disposition": `attachment; filename="${file.filename}"`,
    });
    res.send(file.xml);
  }

  @Get(":id/xrechnung/check")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: "Check an issued invoice against the German XRechnung (BR-DE) rules",
    description: "Returns `{ issues: [{ rule, field, code, severity }] }`. Companies taxed in Germany only (`xrechnung_de_only`).",
  })
  async checkXRechnung(@Req() req: TenantScopedRequest, @Param("id") id: string, @Query("leitweg_id") leitwegId?: string) {
    await assertInvoiceOpen(req.tenantDb!, id, req.user!);
    return this.invoicesService.checkInvoiceXRechnung(req.tenantDb!, req.user!.tenantId, id, leitwegId?.slice(0, 50));
  }

  /** XRechnung 3.0 (UBL), the German EN 16931 e-invoice, rendered on demand like the UBL above. */
  @Get(":id/xrechnung")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: "Download an issued invoice as XRechnung 3.0 (UBL) XML",
    description:
      "For companies taxed in Germany (400 `xrechnung_de_only` otherwise). `leitweg_id` is the public " +
      "buyer's Leitweg-ID, optional between businesses. 400 `ubl_invoice_only` for proformas and quotes.",
  })
  async downloadXRechnung(
    @Req() req: TenantScopedRequest,
    @Param("id") id: string,
    @Res() res: Response,
    @Query("leitweg_id") leitwegId?: string,
  ): Promise<void> {
    await assertInvoiceOpen(req.tenantDb!, id, req.user!);
    const xml = await this.invoicesService.generateInvoiceXRechnung(req.tenantDb!, req.user!.tenantId, id, leitwegId?.slice(0, 50));
    await this.logDownload(req, id, "XRechnung");
    res.set({
      "Content-Type": "application/xml",
      "Content-Disposition": `inline; filename="invoice-${id}.xrechnung.xml"`,
    });
    res.send(xml);
  }

  /** ZUGFeRD / Factur-X: the invoice PDF as PDF/A-3 with its CII XML embedded. */
  @Get(":id/zugferd")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: "Download an issued invoice as a ZUGFeRD / Factur-X hybrid PDF",
    description:
      "PDF/A-3 with the UN/CEFACT CII XML embedded, for companies whose country uses it (Germany: ZUGFeRD, France: " +
      "Factur-X; 400 `hybrid_pdf_unsupported` otherwise). `profile` is `en16931` or `xrechnung` (default: `xrechnung` " +
      "when there is a Leitweg-ID). `leitweg_id` overrides the one stored on the contact. 400 `ubl_invoice_only` for " +
      "proformas and quotes.",
  })
  async downloadZugferd(
    @Req() req: TenantScopedRequest,
    @Param("id") id: string,
    @Res() res: Response,
    @Query("profile") profile?: string,
    @Query("leitweg_id") leitwegId?: string,
  ): Promise<void> {
    await assertInvoiceOpen(req.tenantDb!, id, req.user!);
    const pdf = await this.invoicesService.generateInvoiceZugferd(req.tenantDb!, req.user!.tenantId, id, {
      profile: profile?.slice(0, 20),
      leitwegId: leitwegId?.slice(0, 50),
    });
    await this.logDownload(req, id, "ZUGFeRD");
    res.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${pdf.filename}"`,
    });
    res.send(pdf.content);
  }

  /** Italy: FatturaPA for the company to upload in "Fatture e Corrispettivi" itself. */
  @Get(":id/fatturapa")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: "Download an issued invoice as FatturaPA XML (FPR12) – Italian companies only",
    description:
      "The company submits the file to SdI itself (Fatture e Corrispettivi). `supply=services|goods` is required for a " +
      "supply abroad without Italian VAT (`fatturapa_supply_kind_required`). 400 `country_not_supported` for a company " +
      "outside Italy, or a `fatturapa_…` code naming what SdI would reject.",
  })
  async downloadFatturaPa(
    @Req() req: TenantScopedRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Query("supply") supply: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    if (supply !== undefined && supply !== "services" && supply !== "goods") throw new BadRequestException("invalid_supply");
    await assertInvoiceOpen(req.tenantDb!, id, req.user!);
    const file = await this.invoicesService.generateNationalEInvoice(req.tenantDb!, req.user!.tenantId, id, "fatturapa", { supply });
    await this.logDownload(req, id, "FatturaPA");
    sendXmlFile(res, file);
  }

  /** Romania: RO e-Factura (CIUS-RO) for the company to upload in SPV itself. */
  @Get(":id/ro-efactura")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: "Download an issued invoice as RO e-Factura XML (UBL 2.1, CIUS-RO) – Romanian companies only",
    description:
      "The company submits the file to ANAF itself (SPV). 400 `country_not_supported` for a company outside Romania, " +
      "or a `ro_…` code naming the BR-RO rule the data breaks.",
  })
  async downloadRoEFactura(
    @Req() req: TenantScopedRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Res() res: Response,
  ): Promise<void> {
    await assertInvoiceOpen(req.tenantDb!, id, req.user!);
    const file = await this.invoicesService.generateNationalEInvoice(req.tenantDb!, req.user!.tenantId, id, "ro-efactura");
    await this.logDownload(req, id, "RO e-Factura");
    sendXmlFile(res, file);
  }
}

function sendXmlFile(res: Response, file: { filename: string; xml: string }): void {
  res.set({
    "Content-Type": "application/xml",
    "Content-Disposition": `attachment; filename="${file.filename}"`,
  });
  res.send(file.xml);
}
