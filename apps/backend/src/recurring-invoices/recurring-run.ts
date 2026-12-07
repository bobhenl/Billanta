import type * as schema from "../../drizzle/schema";
import type { NotificationEvent } from "../notifications/notification-prefs";
import { isSealed } from "../vault/sealed";
import { emailIsSealed } from "../vault/sealed-contacts";
import { documentIsSealed } from "../vault/vault-email";
import { addDays, advanceNextRunDate, autoIssueSkip, isScheduleEnded, isTemplateDue, type AutoIssueSkip } from "./schedule";
import { lineItemsFromSnapshot, type LineItemSnapshot } from "./snapshot-items";

type Template = typeof schema.recurringInvoiceTemplates.$inferSelect;
type Invoice = typeof schema.invoices.$inferSelect;
type Contact = typeof schema.contacts.$inferSelect;
type NewInvoice = typeof schema.invoices.$inferInsert;
type NewLineItem = typeof schema.invoiceLineItems.$inferInsert;

/**
 * Everything one run reads and writes, inside the tenant's transaction. The
 * cron gives it the real tables (recurring-invoice-generation.service.ts),
 * the spec an in-memory copy, so the run's rules are tested without a
 * database.
 */
export interface RecurringRunStore {
  tenant(): Promise<{ subscriptionStatus: string | null; defaultDueDays: number; language: string }>;
  contact(id: string): Promise<Contact | null>;
  /** The member who switched "issue and e-mail" on may still issue and send. */
  issuerAllowed(userId: string): Promise<boolean>;
  /** null when this schedule already has an invoice for this run date. */
  insertInvoice(values: NewInvoice): Promise<Invoice | null>;
  insertLineItems(items: NewLineItem[]): Promise<void>;
  markNeedsAttention(invoiceId: string): Promise<void>;
  updateTemplate(id: string, patch: Partial<Template>): Promise<void>;
  /** Runs `fn` inside a savepoint: on a throw, what it wrote is undone and the error rethrown. */
  savepoint<T>(name: string, fn: () => Promise<T>): Promise<T>;
}

/** The two invoice operations an auto run uses: the same issue and send as the dashboard buttons. */
export interface RecurringIssuer {
  issue(invoiceId: string, userId: string): Promise<unknown>;
  send(invoiceId: string, userId: string): Promise<unknown>;
}

export interface RecurringNotice {
  kind: NotificationEvent;
  payload: { title: string; body?: string; link?: string };
}

export type RecurringRunResult = schema.RecurringRunOutcome & { templateId: string; duplicate?: boolean };

const ymd = (d: Date) => d.toISOString().slice(0, 10);

const SKIP_TEXT: Record<AutoIssueSkip | "issue_failed" | "send_failed", string> = {
  plan_lapsed: "předplatné není aktivní, takže faktura zůstala jako koncept",
  no_issuer: "člověk, který automatické vystavení zapnul, už nemá právo vystavovat a odesílat",
  no_email: "odběratel nemá e-mail",
  email_sealed: "e-mail odběratele je šifrovaný a server ho nepřečte",
  sealed: "doklad obsahuje šifrované údaje, které server nevytiskne",
  issue_failed: "vystavení se nepovedlo",
  send_failed: "faktura je vystavená, ale e-mail se nepodařilo odeslat",
};

/**
 * One run of a due schedule: the invoice for `template.nextRunDate`, then
 * the schedule moves on by one period.
 *
 * - The invoice carries the schedule and the run date, which are unique
 *   together, so a retry of the same run (a second cron, a crash before the
 *   commit) finds the existing invoice and makes, issues and sends nothing.
 * - "draft" mode leaves a draft for review: the issue date is set when a
 *   member issues it, the due date counts from the run.
 * - "auto" mode issues with the run day as issue date and taxable supply
 *   date, as the member who switched it on, through the normal issue path
 *   (numbering, party snapshots, exchange rate, plan document limit), then
 *   e-mails it through the normal send path. Anything that would stop a
 *   person in the dashboard stops the run too: it leaves the draft marked
 *   for attention and tells the company why.
 */
export async function runRecurringTemplate(
  deps: { store: RecurringRunStore; issuer: RecurringIssuer; now?: () => Date },
  tenantId: string,
  template: Template,
  asOf: Date,
): Promise<{ result: RecurringRunResult; notices: RecurringNotice[] }> {
  const { store, issuer } = deps;
  const now = deps.now?.() ?? new Date();
  const runDate = ymd(template.nextRunDate);
  const notices: RecurringNotice[] = [];
  const tenant = await store.tenant();
  const contact = await store.contact(template.contactId);
  const auto = template.mode === "auto";
  const snapshot = (template.lineItemsSnapshot ?? []) as LineItemSnapshot[];

  const invoice = await store.insertInvoice({
    tenantId,
    contactId: template.contactId,
    // Each run takes the customer's current contact person, as a new invoice in the form would.
    buyerContactPerson: contact?.contactPerson ?? null,
    currency: template.currency,
    language: tenant.language,
    // Sealed amounts stay sealed: the draft gets the template's totals envelope as it is.
    encAmounts: template.encAmounts ?? null,
    status: "draft",
    source: "recurring",
    recurringTemplateId: template.id,
    recurringRunDate: runDate,
    dueDate: addDays(asOf, template.dueInDays ?? tenant.defaultDueDays),
    // A draft gets its issue date when a member issues it; an auto run is issued today.
    issueDate: auto ? asOf : null,
    taxableSupplyDate: auto ? asOf : null,
  });

  const advance = async (outcome: schema.RecurringRunOutcome | null) => {
    const counted = outcome !== null;
    const next = {
      ...template,
      nextRunDate: advanceNextRunDate(template.nextRunDate, template.frequency, template.intervalCount, template.startDate.getUTCDate()),
      runsCount: template.runsCount + (counted ? 1 : 0),
    };
    await store.updateTemplate(template.id, {
      nextRunDate: next.nextRunDate,
      runsCount: next.runsCount,
      // The last run switches the schedule off; it then shows as ended.
      ...(isScheduleEnded(next) && { isActive: false }),
      ...(counted && { lastRunAt: now, lastOutcome: outcome }),
      updatedAt: now,
    });
  };

  if (!invoice) {
    // This date has run before; only the schedule moves on.
    await advance(null);
    return { result: { templateId: template.id, invoiceId: null, runDate, result: "skipped", reason: "duplicate", duplicate: true }, notices };
  }

  const items = lineItemsFromSnapshot(snapshot, tenantId, invoice.id);
  if (items.length > 0) await store.insertLineItems(items);

  const customer = contact && !isSealed(contact.legalName) ? contact.legalName : null;
  const link = `/invoices/${invoice.id}`;
  const finish = async (outcome: schema.RecurringRunOutcome) => {
    await advance(outcome);
    return { result: { ...outcome, templateId: template.id }, notices };
  };

  if (!auto) {
    notices.push({
      kind: "draft_ready",
      payload: { title: "Nový koncept z pravidelné faktury", body: customer ? `Odběratel: ${customer}` : undefined, link },
    });
    return finish({ invoiceId: invoice.id, runDate, result: "draft" });
  }

  const skip = autoIssueSkip({
    subscriptionStatus: tenant.subscriptionStatus,
    issuerAllowed: template.autoIssueUserId ? await store.issuerAllowed(template.autoIssueUserId) : false,
    contactEmail: contact?.email,
    emailSealed: emailIsSealed(contact),
    documentSealed: documentIsSealed(invoice, items, contact),
  });
  const leaveDraft = async (reason: AutoIssueSkip | "issue_failed", detail?: string) => {
    await store.markNeedsAttention(invoice.id);
    notices.push({
      kind: "draft_ready",
      payload: {
        title: "Pravidelná faktura nebyla vystavena",
        body: `Koncept čeká na kontrolu: ${SKIP_TEXT[reason]}${detail ? ` (${detail})` : ""}.`.slice(0, 1000),
        link,
      },
    });
    return finish({ invoiceId: invoice.id, runDate, result: "skipped", reason });
  };
  if (skip) return leaveDraft(skip);

  const userId = template.autoIssueUserId!;
  try {
    await store.savepoint("recurring_issue", () => issuer.issue(invoice.id, userId));
  } catch (err) {
    return leaveDraft("issue_failed", errorCode(err));
  }
  try {
    await store.savepoint("recurring_send", () => issuer.send(invoice.id, userId));
  } catch (err) {
    notices.push({
      kind: "draft_ready",
      payload: { title: "Pravidelná faktura neodešla", body: `${SKIP_TEXT.send_failed} (${errorCode(err)}). Odešlete ji z detailu faktury.`, link },
    });
    return finish({ invoiceId: invoice.id, runDate, result: "issued", reason: "send_failed" });
  }
  return finish({ invoiceId: invoice.id, runDate, result: "sent" });
}

/**
 * Every due schedule of one tenant, each in its own savepoint: one that
 * fails undoes only its own writes and is tried again on the next run.
 * Paused, deleted and ended schedules are never due.
 */
export async function runDueTemplates(
  deps: { store: RecurringRunStore; issuer: RecurringIssuer; now?: () => Date; onError?: (template: Template, err: unknown) => void },
  tenantId: string,
  templates: Template[],
  asOf: Date,
): Promise<{ results: RecurringRunResult[]; notices: RecurringNotice[] }> {
  const results: RecurringRunResult[] = [];
  const notices: RecurringNotice[] = [];
  for (const template of templates.filter((t) => isTemplateDue(t, asOf))) {
    try {
      const run = await deps.store.savepoint("recurring_run", () => runRecurringTemplate(deps, tenantId, template, asOf));
      results.push(run.result);
      notices.push(...run.notices);
    } catch (err) {
      deps.onError?.(template, err);
    }
  }
  return { results, notices };
}

/** A short, stable reason from a Nest exception or any error, for the notice and the stored outcome. */
function errorCode(err: unknown): string {
  const response = (err as { getResponse?: () => unknown }).getResponse?.();
  if (response && typeof response === "object") {
    const r = response as { error?: unknown; message?: unknown };
    if (typeof r.error === "string" && /^[a-z_]+$/.test(r.error)) return r.error;
    if (typeof r.message === "string") return r.message.slice(0, 200);
  }
  if (typeof response === "string") return response.slice(0, 200);
  return (err instanceof Error ? err.message : String(err)).slice(0, 200);
}
