import { CanActivate, ExecutionContext, ForbiddenException } from "@nestjs/common";
import { TURNSTILE_TOKEN_HEADER, verifyTurnstileToken } from "@faktur/cz-compliance";
import type { Request } from "express";
import { visitorAddress } from "../guest-invoices/guest-limits";

/**
 * Cloudflare Turnstile on the public endpoints a bot could use to make us
 * send mail or notify a company (newsletter sign-up, profile orders and
 * messages). Off while TURNSTILE_SECRET_KEY is empty; with it set, a request
 * without a valid token for this action gets 403 `captcha_failed`.
 *
 * The browser never calls these endpoints itself: the frontend's server code
 * does, and passes the widget's token on in the `x-turnstile-token` header,
 * so the request bodies and their zod schemas stay as they are.
 */
export async function assertTurnstile(
  req: Pick<Request, "headers" | "ip">,
  action: string,
  env: Record<string, string | undefined> = process.env,
  fetchImpl?: typeof fetch,
): Promise<void> {
  const result = await verifyTurnstileToken({
    secret: env.TURNSTILE_SECRET_KEY,
    token: req.headers[TURNSTILE_TOKEN_HEADER],
    ip: visitorAddress(req.ip ?? "", req),
    action,
    fetchImpl,
  });
  if (!result.ok) throw new ForbiddenException({ error: "captcha_failed", reason: result.reason });
}

/** `@UseGuards(new TurnstileGuard("newsletter"))`. Runs before the body is parsed into a DTO. */
export class TurnstileGuard implements CanActivate {
  constructor(private readonly action: string) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    await assertTurnstile(context.switchToHttp().getRequest<Request>(), this.action);
    return true;
  }
}
