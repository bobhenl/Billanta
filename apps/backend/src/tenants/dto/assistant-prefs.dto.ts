import { createZodDto } from "nestjs-zod";
import { assistantPrefsInputSchema } from "../../mcp/assistant-abilities";

/** PUT /v1/tenants/me/assistant – what AI assistants may do beyond the safe default. */
export class AssistantPrefsDto extends createZodDto(assistantPrefsInputSchema) {}
