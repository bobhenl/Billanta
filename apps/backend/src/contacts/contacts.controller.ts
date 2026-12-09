import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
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
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { parseIdempotencyKey } from "../common/idempotency";
import type { TenantScopedRequest } from "../tenancy/tenant-context.middleware";
import { COMPANY_REGISTRIES, ContactsService, registryPartOf, type CompanyRegistry } from "./contacts.service";
import { eq } from "drizzle-orm";
import * as schema from "../../drizzle/schema";
import { lookupBuyer } from "../ai/buyer-lookup";
import { tenantTaxCountry } from "../tenants/home-currency";
import { AresLookupDto } from "./dto/ares-lookup.dto";
import { BuyerLookupDto } from "./dto/buyer-lookup.dto";
import { ContactVisibilityDto } from "./dto/contact-visibility.dto";
import { CreateContactDto } from "./dto/create-contact.dto";
import { PortalSlugDto } from "./dto/portal-slug.dto";
import { StarContactDto } from "./dto/star-contact.dto";
import { UpdateContactDto } from "./dto/update-contact.dto";

const MAX_CSV_SIZE_BYTES = 2 * 1024 * 1024;

/** multer `MemoryStorage` file shape — see the same type in `bank-reconciliation.controller.ts`. */
interface UploadedCsvFile {
  originalname: string;
  size: number;
  buffer: Buffer;
}

@ApiTags("contacts")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("v1/contacts")
export class ContactsController {
  constructor(private readonly contactsService: ContactsService) {}

  @Get()
  @ApiOperation({ summary: "List contacts for the current tenant" })
  list(@Req() req: TenantScopedRequest) {
    return this.contactsService.list(req.tenantDb!);
  }

  // Declared before `:id` so "search" is never captured as an id.
  @Get("search")
  @ApiOperation({
    summary: "Customer typeahead: own contacts + a company register (ARES/RPO, FR, NO, PL or EU VIES)",
    description: "?part=fast leaves out the Slovak name search that registry=auto adds, ?part=slow returns only it (default: both).",
  })
  search(
    @Req() req: TenantScopedRequest,
    @Query("q") q = "",
    @Query("registry") registry?: string,
    @Query("part") part?: string,
    @Query("country") country?: string,
  ) {
    // No registry named (API, MCP): the company's own country decides, so an Irish company never asks ARES.
    const picked = registry && (COMPANY_REGISTRIES as readonly string[]).includes(registry) ? (registry as CompanyRegistry) : "seller";
    return this.contactsService.search(req.tenantDb!, q, picked, registryPartOf(part), country);
  }

  @Get("vat-check")
  @ApiOperation({ summary: "VAT registration of a DIČ: CZ register of VAT payers (ADIS, incl. unreliable payer and published accounts), VIES for other EU states" })
  vatCheck(@Query("dic") dic = "") {
    return this.contactsService.vatCheck(dic);
  }

  @Get("addresses")
  @ApiOperation({ summary: "Address typeahead: RÚIAN via ARES for CZ, OpenStreetMap (Photon) for other countries" })
  addresses(@Query("q") q = "", @Query("country") country = "CZ") {
    return this.contactsService.searchAddresses(q, country);
  }

  @Get("starred")
  @ApiOperation({ summary: "Starred customers (quick picks for a new invoice)" })
  starred(@Req() req: TenantScopedRequest) {
    return this.contactsService.starred(req.tenantDb!);
  }

  @Get("export.csv")
  @ApiOperation({ summary: "All contacts as a Czech-Excel CSV (`;`, UTF-8 BOM) that re-imports as-is" })
  async exportCsv(@Req() req: TenantScopedRequest, @Res() res: Response) {
    const body = await this.contactsService.exportCsv(req.tenantDb!);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="kontakty-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send(body);
  }

  @Post("import")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_CSV_SIZE_BYTES } }))
  @ApiConsumes("multipart/form-data")
  @ApiBody({ schema: { type: "object", properties: { file: { type: "string", format: "binary" } }, required: ["file"] } })
  @ApiOperation({
    summary: "Import contacts from CSV (ours, faktorio, Fakturoid or hand-made; matched by IČO, then name)",
  })
  importCsv(@Req() req: TenantScopedRequest, @UploadedFile() file?: UploadedCsvFile) {
    if (!file) throw new BadRequestException({ error: "no_file" });
    return this.contactsService.importCsv(req.tenantDb!, req.user!.tenantId, file.buffer);
  }

  @Put(":id/star")
  @ApiOperation({ summary: "Star or unstar a contact" })
  star(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() dto: StarContactDto) {
    return this.contactsService.setStarred(req.tenantDb!, id, dto.starred);
  }

  @Post(":id/portal")
  @ApiOperation({ summary: "Turn on the customer's client portal, or issue a new link (the old one stops working)" })
  enablePortal(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.contactsService.setPortal(req.tenantDb!, req.user!.tenantId, id, true);
  }

  @Patch(":id/portal")
  @ApiOperation({ summary: "Set or clear the custom readable name in front of the portal link's key (cosmetic; the key stays the secret)" })
  setPortalSlug(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() dto: PortalSlugDto) {
    return this.contactsService.setPortalSlug(req.tenantDb!, id, dto.slug);
  }

  @Delete(":id/portal")
  @ApiOperation({ summary: "Turn off the customer's client portal" })
  disablePortal(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.contactsService.setPortal(req.tenantDb!, req.user!.tenantId, id, false);
  }

  @Post()
  @ApiOperation({
    summary: "Create a contact",
    description:
      "An IČO that is already saved returns the existing contact, or 409 ico_taken with onDuplicateIco=conflict. " +
      "With an Idempotency-Key header a retry returns the contact the first request created.",
  })
  create(@Req() req: TenantScopedRequest, @Body() dto: CreateContactDto, @Headers("idempotency-key") idempotencyKey?: string) {
    return this.contactsService.create(req.tenantDb!, req.user!.tenantId, dto, parseIdempotencyKey(idempotencyKey));
  }

  @Get(":id/summary")
  @ApiOperation({ summary: "Hover-card aggregates for a contact: invoice count, totals per currency, unpaid/overdue, last invoice date" })
  summary(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.contactsService.summary(req.tenantDb!, req.user!.tenantId, id);
  }

  @Get(":id")
  @ApiOperation({ summary: "Get a contact by id" })
  findOne(@Req() req: TenantScopedRequest, @Param("id") id: string) {
    return this.contactsService.findOne(req.tenantDb!, id);
  }

  @Patch(":id")
  @ApiOperation({ summary: "Update a contact (partial; null clears an optional field)" })
  update(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() dto: UpdateContactDto) {
    return this.contactsService.update(req.tenantDb!, id, dto);
  }

  @Patch(":id/visibility")
  @ApiOperation({
    summary: "Who the client belongs to (ownerUserId) and who else sees it (accessLock: private | admin | accountant | null)",
    description:
      "ownerUserId: company owner or the client's current owner. accessLock: the lock's holder, or the client's owner or an admin when it has none. " +
      "403 visibility_owner_only otherwise; widening needs a step-up. Audited.",
  })
  setVisibility(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() dto: ContactVisibilityDto) {
    return this.contactsService.setVisibility(req.tenantDb!, req.user!, id, dto);
  }

  @Delete(":id")
  @HttpCode(204)
  @ApiOperation({ summary: "Delete a contact (409 contact_in_use when documents reference it)" })
  remove(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.contactsService.remove(req.tenantDb!, id);
  }

  /**
   * `apps/ai-service`'s `enrich_with_ares()` already calls
   * `POST /api/v1/contacts/ares-lookup` (see its docstring) expecting the
   * backend to own ARES lookups via `@faktur/cz-compliance`. Cache-first
   * (24h TTL against the global, non-tenant-scoped `ares_cache` table) —
   * see `ContactsService.aresLookup`'s doc comment. 404s for an unknown
   * IČO rather than returning an empty/null body.
   */
  @Post("ares-lookup")
  @ApiOperation({
    summary: "Look up a company in the ARES registry by IČO",
    description:
      "Cache-first (24h TTL, ares_cache table) against ARES via @faktur/cz-compliance. " +
      "Returns 404 if the IČO doesn't resolve to a registered subject.",
  })
  aresLookup(@Body() dto: AresLookupDto) {
    return this.contactsService.lookupById(dto.ico, dto.country, dto.transient === true);
  }

  /**
   * The AI service's buyer lookup for a company outside CZ/SK: a saved
   * contact, VIES or the buyer country's register, by ID only. 404 when
   * nothing (or no register) knows the buyer, 409 when several companies
   * match; the draft then waits for the person with needs_attention.
   */
  @Post("buyer-lookup")
  @HttpCode(200)
  @ApiOperation({ summary: "Find an invoice buyer by company or VAT ID (saved contact, VIES, national register)" })
  async buyerLookup(@Req() req: TenantScopedRequest, @Body() dto: BuyerLookupDto) {
    const [tenant] = await req.tenantDb!.select({ country: schema.tenants.country }).from(schema.tenants).where(eq(schema.tenants.id, req.user!.tenantId)).limit(1);
    const found = await lookupBuyer(
      req.tenantDb!,
      this.contactsService,
      { companyId: dto.company_id, vatId: dto.vat_id, country: dto.country?.toUpperCase(), name: dto.name },
      tenantTaxCountry(tenant),
    );
    if (found.status === "ambiguous") throw new ConflictException("buyer_ambiguous");
    if (found.status !== "matched") throw new NotFoundException("buyer_not_found");
    const p = found.prefill;
    return {
      contact_id: found.contact?.id ?? null,
      company_id: p.regNumber || p.ico || null,
      legal_name: p.legalName,
      vat_id: p.dic,
      country: p.addressCountry,
      is_vat_payer: p.isVatPayer,
      source: found.contact ? "contact" : (p.source ?? "ARES"),
    };
  }
}
