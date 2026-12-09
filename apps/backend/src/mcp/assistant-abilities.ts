import { z } from "zod";

/**
 * Extra things an owner or admin can let AI assistants (MCP, over an API key
 * or OAuth) do for their company, one switch each, in Settings → Integrations
 * → AI assistant. Off by default. Stored in `tenants.assistant_prefs` and
 * read on every MCP request, so switching one off stops it at once for every
 * connected assistant.
 *
 * What no switch allows, by design (project rule: AI never issues invoices):
 * issuing or sending an invoice or marking it sent, the bank account, payment
 * details and sender e-mail (DASHBOARD_ONLY_COMPANY_FIELDS), deleting an
 * issued or imported document, API keys, team and billing. There is simply
 * no tool for those.
 */
export const ASSISTANT_ABILITIES = [
  // Payment reminder e-mails for invoices that are already issued.
  "reminders",
  // Mark invoices paid / unpaid.
  "payments",
  // Delete drafts that were never issued and weren't imported.
  "delete_drafts",
  // Company details, invoice settings and number series.
  "company_settings",
  // Import contacts in bulk and delete them.
  "contacts",
  // Import bank statements, match and ignore transactions.
  "bank",
  // Add, change and remove webhooks. A webhook sends company data out, so the
  // dashboard asks for a second confirmation for this one.
  "webhooks",
] as const;
export type AssistantAbility = (typeof ASSISTANT_ABILITIES)[number];

export const MAX_ASSISTANT_CONTACTS = 500;

export interface AssistantPrefs {
  abilities: AssistantAbility[];
  /** null = every contact; otherwise the assistant sees and touches only these. */
  contactIds: string[] | null;
}

export const NO_ASSISTANT_PREFS: AssistantPrefs = { abilities: [], contactIds: null };

const uuid = z.string().uuid();

/** The stored jsonb, read defensively: anything unknown counts as "not allowed". */
export function assistantPrefsOf(raw: unknown): AssistantPrefs {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return NO_ASSISTANT_PREFS;
  const r = raw as Record<string, unknown>;
  const abilities = Array.isArray(r.abilities)
    ? ASSISTANT_ABILITIES.filter((a) => (r.abilities as unknown[]).includes(a))
    : [];
  const contactIds = Array.isArray(r.contactIds)
    ? (r.contactIds as unknown[]).filter((id): id is string => uuid.safeParse(id).success).slice(0, MAX_ASSISTANT_CONTACTS)
    : null;
  return { abilities, contactIds };
}

/**
 * PUT /v1/tenants/me/assistant. The two acknowledgements are the dashboard's
 * confirmation dialog: the API refuses a grant that skipped them.
 */
export const assistantPrefsInputSchema = z
  .object({
    abilities: z.array(z.enum(ASSISTANT_ABILITIES)).max(ASSISTANT_ABILITIES.length),
    contact_ids: z.array(uuid).min(1).max(MAX_ASSISTANT_CONTACTS).nullable().default(null),
    acknowledged: z.boolean().default(false),
    webhooks_acknowledged: z.boolean().default(false),
  })
  .strict();
export type AssistantPrefsInput = z.infer<typeof assistantPrefsInputSchema>;

/** The confirmation rule, separate so it is tested on its own. Null = fine. */
export function missingAcknowledgement(input: AssistantPrefsInput): "assistant_ack_required" | "assistant_webhooks_ack_required" | null {
  if (input.abilities.length > 0 && !input.acknowledged) return "assistant_ack_required";
  if (input.abilities.includes("webhooks") && !input.webhooks_acknowledged) return "assistant_webhooks_ack_required";
  return null;
}

export function storedAssistantPrefs(input: AssistantPrefsInput): AssistantPrefs {
  return { abilities: ASSISTANT_ABILITIES.filter((a) => input.abilities.includes(a)), contactIds: input.contact_ids ? [...new Set(input.contact_ids)] : null };
}
