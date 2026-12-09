/**
 * The assistant abilities as the backend knows them (apps/backend/src/mcp/assistant-abilities.ts).
 * Order is the order of the switches in the dialog.
 */
export const ASSISTANT_ABILITIES = ['reminders', 'payments', 'delete_drafts', 'company_settings', 'contacts', 'bank', 'webhooks'] as const;
export type AssistantAbility = (typeof ASSISTANT_ABILITIES)[number];

export interface AssistantPrefs {
  abilities: AssistantAbility[];
  /** null = every contact. */
  contactIds: string[] | null;
}

/** What the assistant does with no switch on. */
export const SAFE_CAN = ['read', 'contacts', 'drafts', 'expenses'] as const;

/** What no switch allows. Mirrors the tools that simply do not exist. */
export const NEVER = ['issue', 'paymentDetails', 'deleteIssued', 'admin'] as const;
