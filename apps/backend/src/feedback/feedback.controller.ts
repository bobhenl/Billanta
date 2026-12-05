import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { createZodDto } from "nestjs-zod";
import { z } from "zod";
import { FEEDBACK_REVIEWS } from "../../drizzle/schema";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { PlatformAdminGuard } from "../partners/platform-admin.guard";
import type { TenantScopedRequest } from "../tenancy/tenant-context.middleware";
import {
  feedbackEmailsSchema,
  publicListQuerySchema,
  reviewFeedbackSchema,
  statusFeedbackSchema,
  submitFeedbackSchema,
} from "./feedback-public";
import { FeedbackService } from "./feedback.service";

class PublicListQuery extends createZodDto(publicListQuerySchema) {}
class SubmitFeedbackDto extends createZodDto(submitFeedbackSchema) {}
class FeedbackEmailsDto extends createZodDto(feedbackEmailsSchema) {}
class ReviewFeedbackDto extends createZodDto(reviewFeedbackSchema) {}
class StatusFeedbackDto extends createZodDto(statusFeedbackSchema) {}
class AdminListQuery extends createZodDto(z.object({ review: z.enum(FEEDBACK_REVIEWS).optional() })) {}

/** PUBLIC board: approved ideas only, public fields only, no guard, no tenant context. */
@ApiTags("public-feedback")
@Controller("v1/public/feedback")
export class PublicFeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  @Get()
  @ApiOperation({ summary: "Approved ideas (never bug reports), by votes or newest" })
  list(@Query() query: PublicListQuery) {
    return this.feedback.listPublic(query);
  }

  @Get("roadmap")
  @ApiOperation({ summary: "Approved planned and done items" })
  roadmap() {
    return this.feedback.roadmap();
  }

  @Get("counts")
  @ApiOperation({ summary: "How many approved items are in each status" })
  counts() {
    return this.feedback.counts();
  }
}

/**
 * Submitting, voting and the user's own items. JwtAuthGuard only: feedback
 * belongs to the person, not to a company, so there is no tenant context.
 */
@ApiTags("feedback")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("v1/me/feedback")
export class MeFeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  @Get()
  @ApiOperation({ summary: "The user's own items, the ids they voted for and the status e-mail switch" })
  me(@Req() req: TenantScopedRequest) {
    return this.feedback.me(req.user!.id);
  }

  @Post()
  @ApiOperation({ summary: "Send an idea or a bug report; it waits for staff review before it is public" })
  submit(@Req() req: TenantScopedRequest, @Body() dto: SubmitFeedbackDto) {
    return this.feedback.submit(req.user!.id, dto);
  }

  @Post(":id/vote")
  @HttpCode(200)
  @ApiOperation({ summary: "Vote for an item, or take the vote back" })
  vote(@Req() req: TenantScopedRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.feedback.toggleVote(req.user!.id, id);
  }

  @Put("emails")
  @ApiOperation({ summary: "Status e-mails about the user's own items on or off" })
  emails(@Req() req: TenantScopedRequest, @Body() dto: FeedbackEmailsDto) {
    return this.feedback.setEmails(req.user!.id, dto.enabled);
  }
}

/** Moderation for Billanta staff (`PLATFORM_ADMIN_EMAILS`). */
@ApiTags("admin-feedback")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PlatformAdminGuard)
@Controller("v1/admin/feedback")
export class AdminFeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  @Get()
  list(@Query() query: AdminListQuery) {
    return this.feedback.listAdmin(query.review);
  }

  @Post(":id/review")
  @HttpCode(200)
  @ApiOperation({ summary: "Approve (publish on the board) or reject" })
  review(@Param("id", ParseUUIDPipe) id: string, @Body() dto: ReviewFeedbackDto) {
    return this.feedback.review(id, dto.review);
  }

  @Post(":id/status")
  @HttpCode(200)
  @ApiOperation({ summary: "Set the status and public note; planned/done/declined e-mail the author once" })
  status(@Param("id", ParseUUIDPipe) id: string, @Body() dto: StatusFeedbackDto) {
    return this.feedback.setStatus(id, dto.status, dto.admin_note);
  }

  @Delete(":id")
  remove(@Param("id", ParseUUIDPipe) id: string) {
    return this.feedback.remove(id);
  }
}
