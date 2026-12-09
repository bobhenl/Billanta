import { isSealed } from "@faktur/cz-compliance";
import { and, eq, like, not, notInArray, type SQL } from "drizzle-orm";
import * as schema from "../../drizzle/schema";
import { effectivePermissions, type PermissionArea } from "../tenancy/permissions";
import { SEALED_PLACEHOLDER } from "../vault/sealed";

/*
 * What of the change history one member may read. Records a member can't see
 * (private, locked, out of their scope) are hidden by the member_visibility
 * policy on audit_log; this adds the role's areas on top, which RLS doesn't
 * know: a member without access to invoices doesn't read invoice entries,
 * one without bank access doesn't read bank-account entries, and so on.
 */

/** The areas an entry type needs, every one at least "read". Empty: every member. */
const ENTITY_AREAS: Record<string, PermissionArea[]> = {
  invoice: ["invoices"],
  contact: ["contacts"],
  expense: ["expenses"],
  // The company's payout accounts: settings, and they are bank details.
  bank_account: ["settings", "bank"],
  tenant: ["settings"],
  api_key: ["settings"],
  oauth_app: ["settings"],
  member: [],
};

/** Imports by `action`: the contacts CSV, platform payouts (invoices and expenses), everything else makes invoices. */
const CONTACTS_IMPORT = "contacts_csv";
const PAYOUT_IMPORT = "payout_%";

export interface AuditViewer {
  role?: string;
  permissions?: unknown;
}

const canRead = (viewer: AuditViewer, area: PermissionArea) => effectivePermissions(viewer.role ?? "", viewer.permissions)[area] !== "none";

/** Entry types the viewer may not read at all. */
export function hiddenEntityTypes(viewer: AuditViewer): string[] {
  return Object.entries(ENTITY_AREAS)
    .filter(([, areas]) => areas.some((a) => !canRead(viewer, a)))
    .map(([type]) => type);
}

/** The WHERE part that leaves out what the viewer's role has no access to; undefined when nothing is. */
export function auditAreaFilter(viewer: AuditViewer): SQL | undefined {
  const a = schema.auditLog;
  const parts: SQL[] = [];
  const hidden = hiddenEntityTypes(viewer);
  if (hidden.length) parts.push(notInArray(a.entityType, hidden));
  const isImport = eq(a.entityType, "import");
  if (!canRead(viewer, "contacts")) parts.push(not(and(isImport, eq(a.action, CONTACTS_IMPORT))!));
  if (!canRead(viewer, "invoices")) parts.push(not(and(isImport, not(eq(a.action, CONTACTS_IMPORT)))!));
  if (!canRead(viewer, "expenses")) parts.push(not(and(isImport, like(a.action, PAYOUT_IMPORT))!));
  return parts.length ? and(...parts) : undefined;
}

/** The company's own account on Settings → Company, logged in `tenant` entries. */
const BANK_FIELD = /^bankAccount/;

/** An entry as the viewer may read it: without bank details unless they have bank access. */
export function entryForViewer<T extends { entityType: string; changes: schema.AuditChange[] }>(entry: T, viewer: AuditViewer): T {
  if (canRead(viewer, "bank") || !entry.changes.some((c) => BANK_FIELD.test(c.field))) return entry;
  return { ...entry, changes: entry.changes.map((c) => (BANK_FIELD.test(c.field) ? { field: c.field, from: null, to: null } : c)) };
}

// ---------------------------------------------------------------------------
// Důvěrný režim: the history never holds what the browser encrypts.
// ---------------------------------------------------------------------------

/** Whether a logged value is, or holds, an `enc:v1:` envelope (a line items list, a snapshot …). */
export function holdsEnvelope(value: unknown): boolean {
  if (isSealed(value)) return true;
  if (Array.isArray(value)) return value.some(holdsEnvelope);
  if (value && typeof value === "object") return Object.values(value).some(holdsEnvelope);
  return false;
}

/**
 * A change that touches an encrypted value keeps only that it happened: the
 * envelope is useless to read, and the other side of a plain → sealed change
 * is exactly the plain text the user just encrypted.
 */
export function confidentialChanges(changes: schema.AuditChange[]): { changes: schema.AuditChange[]; sealing: boolean } {
  let sealing = false;
  const out = changes.map((c) => {
    const from = holdsEnvelope(c.from);
    const to = holdsEnvelope(c.to);
    if (!from && !to) return c;
    // Plain before, sealed after: whatever the history said about it before is plain text too.
    if (to && !from) sealing = true;
    return { field: c.field, from: null, to: null };
  });
  return { changes: out, sealing };
}

/** A label that is an envelope reads as the placeholder. */
export const confidentialLabel = (label: string | null | undefined): string | null | undefined => (isSealed(label) ? SEALED_PLACEHOLDER : label);

/** Fields of a document whose values are its amounts, dropped from the history once the amounts are sealed. */
export const AMOUNT_FIELDS: ReadonlySet<string> = new Set([
  "amountPaid",
  "total",
  "lineItems",
  "cardAmount",
  "paymentFees",
  "receivedCzk",
  "subtotal",
  "vatTotal",
  "exchangeRate",
]);

/** Changes of a document with sealed amounts: the amounts only as "changed". */
export function withoutAmounts(changes: schema.AuditChange[] | undefined): schema.AuditChange[] | undefined {
  return changes?.map((c) => (AMOUNT_FIELDS.has(c.field) ? { field: c.field, from: null, to: null } : c));
}

/** Entry types whose earlier entries are blanked when the record is encrypted (audit_redact_entity). */
export const REDACTABLE_TYPES: ReadonlySet<string> = new Set(["invoice", "contact", "expense"]);
