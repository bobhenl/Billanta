import { createZodDto } from "nestjs-zod";
import { z } from "zod";

const label = z.string().trim().max(80).nullish().transform((v) => v || null);

export const startAllegroSchema = z.object({
  sandbox: z.boolean().default(false),
  label,
});
export class StartAllegroDto extends createZodDto(startAllegroSchema) {}

export const completeAllegroSchema = z.object({
  code: z.string().trim().min(1).max(2000),
  state: z.string().trim().regex(/^[a-f0-9]{48}$/),
});
export class CompleteAllegroDto extends createZodDto(completeAllegroSchema) {}

// Flat rather than a discriminated union, which createZodDto cannot turn into a class.
// The service checks the region and the keys each marketplace needs.
export const connectKeysSchema = z.object({
  marketplace: z.enum(["kaufland", "emag"]),
  label,
  region: z.string().trim().toLowerCase().max(8).nullish().transform((v) => v || null),
  credentials: z.record(z.string().max(200)),
});
export class ConnectKeysDto extends createZodDto(connectKeysSchema) {}

export const updateConnectionSchema = z.object({
  label: z.string().trim().max(80).nullish().transform((v) => (v === undefined ? undefined : v || null)),
  enabled: z.boolean().optional(),
  autoIssue: z.boolean().optional(),
  autoIssueDailyCap: z.number().int().min(1).max(500).optional(),
  ossEnabled: z.boolean().optional(),
});
export class UpdateConnectionDto extends createZodDto(updateConnectionSchema) {}
