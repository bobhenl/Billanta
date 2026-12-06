/**
 * Why a national e-invoice file (FatturaPA, RO e-Factura) can't be built
 * from an invoice. `code` is a snake_case key the API returns and the UI
 * translates; `detail` names the field for logs and tests.
 */
export class EInvoiceRefusal extends Error {
  constructor(
    readonly code: string,
    readonly detail?: string,
  ) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = 'EInvoiceRefusal';
  }
}
