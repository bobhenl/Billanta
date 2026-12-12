import { renderInvoicePdf, type InvoicePdfModel, type PdfFontFamily } from '@faktur/cz-compliance';

/**
 * The invoice PDF drawn in the browser with the same renderer and fonts as
 * the server: sealed invoices (lib/vault/documents.ts) and the live preview
 * of the invoice look (components/invoice-look).
 */

export type PdfFontBuffers = { regular: ArrayBuffer; bold: ArrayBuffer; fallback?: { regular: ArrayBuffer; bold: ArrayBuffer } };
const fontLoads = new Map<string, Promise<PdfFontBuffers | null>>();

function fontPair(base: string, script?: string | null, family?: PdfFontFamily | null): Promise<{ regular: ArrayBuffer; bold: ArrayBuffer }> {
  const params = new URLSearchParams();
  if (script) params.set('script', script);
  // Sans is the files' default, so its URLs (and caches) stay as they were.
  if (family && family !== 'sans') params.set('family', family);
  const query = params.size ? `?${params}` : '';
  return Promise.all(
    (['regular', 'bold'] as const).map((weight) =>
      fetch(`${base}/${weight}${query}`).then((r) => {
        if (!r.ok) throw new Error('font');
        return r.arrayBuffer();
      })
    )
  ).then(([regular, bold]) => ({ regular: regular!, bold: bold! }));
}

/**
 * DejaVu in the model's family (Sans unless the invoice look picks Serif or
 * Mono), as on the server's PDFs; without it Czech letters would be missing.
 * A Japanese or Thai document (`script`) loads that script's font, with
 * DejaVu behind it for what the script font lacks. The dashboard loads them
 * through the session proxy, public pages through `/api/public/pdf-fonts`.
 */
export function pdfFonts(base = '/api/files/invoices/pdf-fonts', script?: string | null, family?: PdfFontFamily | null) {
  const key = `${base}|${script ?? ''}|${family ?? ''}`;
  const cached = fontLoads.get(key);
  if (cached) return cached;
  const load: Promise<PdfFontBuffers | null> = (
    script
      ? Promise.all([fontPair(base, script), fontPair(base, null, family)]).then(([own, fallback]) => ({ ...own, fallback }))
      : fontPair(base, null, family)
  ).catch(() => {
    fontLoads.delete(key);
    return null;
  });
  fontLoads.set(key, load);
  return load;
}

/** The model as PDF bytes; pdfkit is large, so it loads only when something is drawn. */
export async function drawInvoicePdf(model: InvoicePdfModel, fontBase?: string): Promise<Uint8Array> {
  const [{ default: PDFDocument }, f] = await Promise.all([import('pdfkit/js/pdfkit.standalone'), pdfFonts(fontBase, model.fontScript, model.style?.font)]);
  return renderInvoicePdf(PDFDocument, model, f);
}
