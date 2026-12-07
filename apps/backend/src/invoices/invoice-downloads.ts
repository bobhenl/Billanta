import { and, eq, gt, isNull, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "../../drizzle/schema";

type TenantDb = PostgresJsDatabase<typeof schema>;

/** The file a download produced, as shown in the history ("Formát: ISDOC"). */
export type DownloadFormat =
  | "PDF"
  | "ISDOC"
  | "UBL"
  | "KSeF"
  | "XRechnung"
  | "ZUGFeRD"
  | "FatturaPA"
  | "RO e-Factura";

/** "downloaded": a member in the dashboard; "downloaded_public": the buyer through the invoice link. */
export type DownloadAction = "downloaded" | "downloaded_public";

/**
 * A browser's PDF viewer can fetch the same file again (reload, save from
 * the viewer), and people double-click. One entry per person, document and
 * format in this window keeps the history readable without losing the fact.
 */
export const DOWNLOAD_REPEAT_WINDOW_MS = 5 * 60 * 1000;

/**
 * Writes the "who downloaded this document" entry into audit_log, in the
 * caller's tenant transaction, so the owner can tell whether a colleague or
 * the customer took the invoice. The actor and user come from the
 * transaction's settings (the column defaults), so a buyer's entry carries
 * no user and nothing about the visitor (no IP). `userId` only narrows the
 * repeat check to the same member; pass null for the public link, where
 * any repeat in the window counts as the same buyer.
 *
 * Returns whether an entry was written.
 */
export async function recordInvoiceDownload(
  db: TenantDb,
  tenantId: string,
  invoiceId: string,
  format: DownloadFormat,
  opts: { action: DownloadAction; userId: string | null; label?: string | null; now?: Date },
): Promise<boolean> {
  const since = new Date((opts.now ?? new Date()).getTime() - DOWNLOAD_REPEAT_WINDOW_MS);
  const changes: schema.AuditChange[] = [{ field: "format", from: null, to: format }];
  const repeat = await db
    .select({ id: schema.auditLog.id })
    .from(schema.auditLog)
    .where(
      and(
        eq(schema.auditLog.tenantId, tenantId),
        eq(schema.auditLog.entityType, "invoice"),
        eq(schema.auditLog.entityId, invoiceId),
        eq(schema.auditLog.action, opts.action),
        opts.userId ? eq(schema.auditLog.userId, opts.userId) : isNull(schema.auditLog.userId),
        gt(schema.auditLog.createdAt, since),
        sql`${schema.auditLog.changes} @> ${JSON.stringify(changes)}::jsonb`,
      ),
    )
    .limit(1);
  if (repeat.length > 0) return false;

  let label = opts.label;
  if (label === undefined) {
    const [row] = await db
      .select({ invoiceNumber: schema.invoices.invoiceNumber })
      .from(schema.invoices)
      .where(eq(schema.invoices.id, invoiceId))
      .limit(1);
    label = row?.invoiceNumber ?? null;
  }
  await db.insert(schema.auditLog).values({
    tenantId,
    entityType: "invoice",
    entityId: invoiceId,
    entityLabel: label?.slice(0, 200) ?? null,
    action: opts.action,
    changes,
  });
  return true;
}
