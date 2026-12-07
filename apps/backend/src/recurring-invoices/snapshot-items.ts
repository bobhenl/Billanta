/** Shape stored in `recurring_invoice_templates.line_items_snapshot` (jsonb). */
export type LineItemSnapshot = {
  description: string;
  quantity: number;
  unitPrice: number;
  vatRate?: number | null;
  unit?: string | null;
  discountPercent?: number | null;
  /** Sealed amounts (`enc:v1:…`); quantity, price and rate then hold the placeholder. */
  encAmounts?: string | null;
};

/**
 * The draft's line items from a template's snapshot. Descriptions are copied
 * as stored: an encrypted one (`enc:v1:…`) stays the same envelope, so the
 * draft opens in the browser with the same vault key and the server never
 * needs, or gets, the text. A schedule with encrypted texts or amounts only
 * ever makes drafts: the server cannot print them, so a member issues and
 * sends those from the browser.
 */
export function lineItemsFromSnapshot(snapshot: LineItemSnapshot[] | null | undefined, tenantId: string, invoiceId: string) {
  return (snapshot ?? []).map((item, index) => ({
    tenantId,
    invoiceId,
    description: item.description,
    quantity: item.quantity.toString(),
    unitPrice: item.unitPrice.toString(),
    vatRate: item.vatRate != null ? item.vatRate.toString() : null,
    unit: item.unit ?? null,
    discountPercent: (item.discountPercent ?? 0).toString(),
    // Copied as the same envelope, like the description: the draft opens with the same key.
    encAmounts: item.encAmounts ?? null,
    sortOrder: index,
  }));
}
