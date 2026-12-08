import { BadRequestException, Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { z } from "zod";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import type { TenantScopedRequest } from "../tenancy/tenant-context.middleware";
import {
  AccountingService,
  addAccountSchema,
  journalQuerySchema,
  ledgerQuerySchema,
  lockSchema,
  rangeSchema,
  updateAccountSchema,
} from "./accounting.service";
import { PostingService } from "./posting.service";

function parse<T extends z.ZodTypeAny>(schema: T, input: unknown, code: string): z.infer<T> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new BadRequestException(code);
  return parsed.data;
}

/**
 * Podvojné účetnictví (preview, off unless the company turns it on). Reading
 * follows the "reports" area; `settings/*` is owner and admin only
 * (RoleAccessGuard).
 */
@ApiTags("accounting")
@Controller("v1/accounting")
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class AccountingController {
  constructor(
    private readonly accounting: AccountingService,
    private readonly posting: PostingService,
  ) {}

  @Get("status")
  @ApiOperation({ summary: "Whether accounting can be turned on for the company, is on, and the period lock" })
  status(@Req() req: TenantScopedRequest) {
    return this.accounting.status(req.tenantDb!, req.user!.tenantId);
  }

  @Post("settings/enable")
  @HttpCode(200)
  @ApiOperation({ summary: "Turn accounting on and seed the chart of accounts" })
  enable(@Req() req: TenantScopedRequest) {
    return this.accounting.enable(req.tenantDb!, req.user!.tenantId, req.user!.id ?? null);
  }

  @Post("settings/disable")
  @HttpCode(200)
  @ApiOperation({ summary: "Hide accounting again; the ledger is kept" })
  disable(@Req() req: TenantScopedRequest) {
    return this.accounting.disable(req.tenantDb!, req.user!.tenantId);
  }

  @Post("settings/lock")
  @HttpCode(200)
  @ApiOperation({ summary: "Lock the ledger through a day (forward only); later corrections land on the first open day" })
  lock(@Req() req: TenantScopedRequest, @Body() body: unknown) {
    return this.accounting.lock(req.tenantDb!, req.user!.tenantId, parse(lockSchema, body, "invalid_date").lockedThrough);
  }

  @Post("sync")
  @HttpCode(200)
  @ApiOperation({ summary: "Post new and changed documents and payments; stornos for what no longer posts. Safe to repeat." })
  sync(@Req() req: TenantScopedRequest) {
    return this.posting.sync(req.tenantDb!, req.user!.tenantId, req.user!.id ?? null);
  }

  @Get("accounts")
  @ApiOperation({ summary: "Účtový rozvrh" })
  accounts(@Req() req: TenantScopedRequest) {
    return this.accounting.accounts(req.tenantDb!, req.user!.tenantId);
  }

  @Post("accounts")
  @ApiOperation({ summary: "Add an analytic account under an existing synthetic one" })
  addAccount(@Req() req: TenantScopedRequest, @Body() body: unknown) {
    return this.accounting.addAccount(req.tenantDb!, req.user!.tenantId, parse(addAccountSchema, body, "invalid_account"));
  }

  @Patch("accounts/:id")
  @ApiOperation({ summary: "Rename or (de)activate an account the company added" })
  updateAccount(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.accounting.updateAccount(req.tenantDb!, req.user!.tenantId, id, parse(updateAccountSchema, body, "invalid_account"));
  }

  @Get("journal")
  @ApiOperation({ summary: "Účetní deník for ?from=&to= (YYYY-MM-DD), paged by ?page=" })
  journal(@Req() req: TenantScopedRequest, @Query() query: Record<string, string>) {
    return this.accounting.journal(req.tenantDb!, req.user!.tenantId, parse(journalQuerySchema, query, "invalid_range"));
  }

  @Get("ledger")
  @ApiOperation({ summary: "Hlavní kniha of one ?account= for ?from=&to=" })
  ledger(@Req() req: TenantScopedRequest, @Query() query: Record<string, string>) {
    return this.accounting.generalLedger(req.tenantDb!, req.user!.tenantId, parse(ledgerQuerySchema, query, "invalid_range"));
  }

  @Get("trial-balance")
  @ApiOperation({ summary: "Obratová předvaha for ?from=&to=" })
  trialBalance(@Req() req: TenantScopedRequest, @Query() query: Record<string, string>) {
    return this.accounting.trialBalance(req.tenantDb!, req.user!.tenantId, parse(rangeSchema, query, "invalid_range"));
  }
}
