import { createZodDto } from "nestjs-zod";
import { z } from "zod";
import { MAX_DAILY_LIMIT } from "../../order-invoices/order-issuing";
import { OAUTH_SCOPES, validRedirectUri } from "../oauth.util";

const redirectUris = z
  .array(z.string().trim().refine(validRedirectUri, { message: "invalid_redirect_uri" }))
  .min(1)
  .max(10);
const allowedScopes = z.array(z.enum(OAUTH_SCOPES)).min(1).max(OAUTH_SCOPES.length);

/** Billanta staff registering a platform (admin area). */
export const createOAuthClientSchema = z.object({
  name: z.string().trim().min(1).max(100),
  homepage_url: z.string().trim().url().max(500).nullish(),
  redirect_uris: redirectUris,
  // false = a public client (browser or mobile app) that cannot keep a secret.
  confidential: z.boolean().default(true),
  allowed_scopes: allowedScopes.default(["read", "write"]),
});
export class CreateOAuthClientDto extends createZodDto(createOAuthClientSchema) {}

export const updateOAuthClientSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  homepage_url: z.string().trim().url().max(500).nullish(),
  redirect_uris: redirectUris.optional(),
  allowed_scopes: allowedScopes.optional(),
  // Disabling stops every token of the app at once; enabling again revives the live connections.
  disabled: z.boolean().optional(),
});
export class UpdateOAuthClientDto extends createZodDto(updateOAuthClientSchema) {}

/** The consent screen's answer, sent by the dashboard with the chosen company as X-Tenant-Id. */
export const authorizeSchema = z.object({
  client_id: z.string().trim().min(1).max(64),
  redirect_uri: z.string().trim().min(1).max(500),
  scope: z.string().trim().max(200).optional(),
  state: z.string().max(500).optional(),
  code_challenge: z.string().max(128).optional(),
  code_challenge_method: z.string().max(10).optional(),
  // RFC 8707: the server the token is for. Only the MCP endpoint is accepted (src/mcp/mcp-auth.ts).
  resource: z.string().max(500).optional(),
  decision: z.enum(["allow", "deny"]),
});
export class AuthorizeDto extends createZodDto(authorizeSchema) {}

/** Settings → Connected apps → order issuing. */
export const orderIssuingSchema = z.object({
  enabled: z.boolean(),
  daily_limit: z.number().int().min(1).max(MAX_DAILY_LIMIT),
  // null = the default for the home currency (order-issuing.ts).
  max_amount: z.number().positive().max(1_000_000).nullable(),
});
export class OrderIssuingDto extends createZodDto(orderIssuingSchema) {}
