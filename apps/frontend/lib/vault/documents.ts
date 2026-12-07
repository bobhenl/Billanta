import {
  decodeItemAmounts,
  fillSealedIsdocAmounts,
  fillSealedPdfAmounts,
  generateIsdocXml,
  generateUblInvoiceXml,
  isSealed,
  open,
  openInvoicePdfModel,
  renderInvoicePdf,
  renderTaxReturnPdf,
  type InvoicePdfModel,
  type TaxReturnReport,
  type IsdocInvoiceInput,
  type UblOptions,
  type VaultKey
} from '@faktur/cz-compliance';
import { openPaymentWith, sealedQrPng } from './amounts';

/**
 * Důvěrný režim: the PDF and ISDOC of a sealed invoice are made here, in the
 * browser. The server hands over the same layout data it prints from, with
 * the notes and item texts still encrypted; the key never leaves this tab.
 */

export interface RenderedDocument {
  filename: string;
  blob: Blob;
}

/** A backend error code ("confidential_content", "not_found"…), so callers can map it to text. */
export class DocumentError extends Error {}

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`/api/files/${path}`, { cache: 'no-store' });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: unknown; error?: unknown } | null;
    const code = typeof body?.message === 'string' ? body.message : typeof body?.error === 'string' ? body.error : 'download_failed';
    throw new DocumentError(code);
  }
  return (await res.json()) as T;
}

type Fonts = { regular: ArrayBuffer; bold: ArrayBuffer; fallback?: { regular: ArrayBuffer; bold: ArrayBuffer } };
const fontLoads = new Map<string, Promise<Fonts | null>>();

function fontPair(base: string, script?: string | null): Promise<{ regular: ArrayBuffer; bold: ArrayBuffer }> {
  const query = script ? `?script=${encodeURIComponent(script)}` : '';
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
 * DejaVu Sans, as on the server's PDFs; without it Czech letters would be
 * missing. A Japanese or Thai document (`model.fontScript`) loads that
 * script's font, with DejaVu behind it for what the script font lacks. The
 * dashboard loads them through the session proxy, the client's public page
 * through `/api/public/pdf-fonts`.
 */
function pdfFonts(base = '/api/files/invoices/pdf-fonts', script?: string | null) {
  const key = `${base}|${script ?? ''}`;
  const cached = fontLoads.get(key);
  if (cached) return cached;
  const load: Promise<Fonts | null> = (
    script
      ? Promise.all([fontPair(base, script), fontPair(base)]).then(([own, fallback]) => ({ ...own, fallback }))
      : fontPair(base)
  ).catch(() => {
    fontLoads.delete(key);
    return null;
  });
  fontLoads.set(key, load);
  return load;
}

/**
 * Category "amounts": the real numbers into the model, from the item
 * envelopes `openItem` opens (the vault key, or the client's link key).
 * The payments open the same way; one that stays closed fails the whole
 * PDF rather than print a rest due that is too high.
 */
async function withAmounts(model: InvoicePdfModel, openItem: (cipher: string) => Promise<string>): Promise<InvoicePdfModel> {
  if (!model.sealedAmounts) return model;
  const items = await Promise.all(model.sealedAmounts.items.map(async (cipher) => decodeItemAmounts(await openItem(cipher))));
  const payments = await Promise.all((model.sealedAmounts.payments ?? []).map((cipher) => openPaymentWith(openItem, cipher)));
  return (await fillSealedPdfAmounts(model, items, sealedQrPng, payments)).model;
}

async function drawPdf(model: InvoicePdfModel, fontBase?: string): Promise<Uint8Array> {
  // pdfkit is large; only someone downloading a sealed invoice loads it.
  const [{ default: PDFDocument }, f] = await Promise.all([import('pdfkit/js/pdfkit.standalone'), pdfFonts(fontBase, model.fontScript)]);
  return renderInvoicePdf(PDFDocument, model, f);
}

/** The tax-return basis as a PDF, drawn here when its income includes sealed amounts. */
export async function drawTaxReturnPdf(report: TaxReturnReport): Promise<Blob> {
  const [{ default: PDFDocument }, f] = await Promise.all([import('pdfkit/js/pdfkit.standalone'), pdfFonts()]);
  return new Blob([(await renderTaxReturnPdf(PDFDocument, report, f)) as BlobPart], { type: 'application/pdf' });
}

/**
 * `download`: the member is saving the file, so the server notes it in the
 * document's history. Drawing it to attach to an e-mail is not a download.
 */
const downloadQuery = (download?: boolean) => (download ? '?download=1' : '');

export async function renderSealedPdf(key: VaultKey, invoiceId: string, opts: { download?: boolean } = {}): Promise<RenderedDocument> {
  const { filename, model } = await getJson<{ filename: string; model: InvoicePdfModel }>(`invoices/${invoiceId}/pdf-model${downloadQuery(opts.download)}`);
  const opener = (value: string) => open(key, value);
  const pdf = await drawPdf(await withAmounts(await openInvoicePdfModel(model, opener), opener));
  return { filename, blob: new Blob([pdf as BlobPart], { type: 'application/pdf' }) };
}

/**
 * The client's /i/ page: the PDF of an encrypted document, with the item
 * texts the page already opened with its link key (`openItem` maps a
 * ciphertext to its text, or throws when it stayed closed).
 */
export async function renderClientPdf(token: string, openItem: (cipher: string) => Promise<string>): Promise<RenderedDocument> {
  const res = await fetch(`/api/public/invoices/${encodeURIComponent(token)}/pdf-model`, { cache: 'no-store' });
  if (!res.ok) throw new DocumentError('download_failed');
  const { filename, model } = (await res.json()) as { filename: string; model: InvoicePdfModel };
  const pdf = await drawPdf(await withAmounts(await openInvoicePdfModel(model, openItem), openItem), '/api/public/pdf-fonts');
  return { filename, blob: new Blob([pdf as BlobPart], { type: 'application/pdf' }) };
}

/** ISDOC and UBL share one input; the item texts and the buyer (category "contacts") can be sealed in it. */
async function openInput(key: VaultKey, input: IsdocInvoiceInput): Promise<IsdocInvoiceInput> {
  const opened = async <T extends string | undefined>(v: T): Promise<T> => (isSealed(v) ? ((await open(key, v)) as T) : v);
  const lineItems = await Promise.all(input.lineItems.map(async (item) => ({ ...item, description: await opened(item.description) })));
  const c = input.customer;
  const customer = {
    ...c,
    legalName: await opened(c.legalName),
    address: { ...c.address, street: await opened(c.address.street), city: await opened(c.address.city), postalCode: await opened(c.address.postalCode) },
    email: await opened(c.email),
    phone: await opened(c.phone),
    contactName: await opened(c.contactName)
  };
  return { ...input, lineItems, customer };
}

/** Category "amounts": the item envelopes in the input's line order (null when the amounts are plain). */
type SealedInputAmounts = { items: string[]; reverseCharge: boolean; depositIsTotal?: boolean } | null | undefined;

async function inputWithAmounts(key: VaultKey, input: IsdocInvoiceInput, sealed: SealedInputAmounts): Promise<IsdocInvoiceInput> {
  const opened = await openInput(key, input);
  if (!sealed) return opened;
  const items = await Promise.all(sealed.items.map(async (cipher) => decodeItemAmounts(await open(key, cipher))));
  return fillSealedIsdocAmounts(opened, items, { reverseCharge: sealed.reverseCharge, depositIsTotal: sealed.depositIsTotal });
}

export async function renderSealedIsdoc(key: VaultKey, invoiceId: string, opts: { download?: boolean } = {}): Promise<RenderedDocument> {
  const { filename, input, sealedAmounts } = await getJson<{ filename: string; input: IsdocInvoiceInput; sealedAmounts?: SealedInputAmounts }>(
    `invoices/${invoiceId}/isdoc-input${downloadQuery(opts.download)}`
  );
  const xml = generateIsdocXml(await inputWithAmounts(key, input, sealedAmounts));
  return { filename, blob: new Blob([xml], { type: 'application/xml' }) };
}

export async function renderSealedUbl(key: VaultKey, invoiceId: string, opts: { download?: boolean } = {}): Promise<RenderedDocument> {
  const { filename, input, options, sealedAmounts } = await getJson<{
    filename: string;
    input: IsdocInvoiceInput;
    options: UblOptions;
    sealedAmounts?: SealedInputAmounts;
  }>(`invoices/${invoiceId}/ubl-input${downloadQuery(opts.download)}`);
  const filled = await inputWithAmounts(key, input, sealedAmounts);
  // The final invoice of a paid proforma: the server could not know the prepaid sum.
  const deposit = filled.totals.paidDepositsAmount;
  const xml = generateUblInvoiceXml(filled, deposit ? { ...options, prepaidAmount: deposit } : options);
  return { filename, blob: new Blob([xml], { type: 'application/xml' }) };
}

export function saveDocument(doc: RenderedDocument): void {
  const url = URL.createObjectURL(doc.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = doc.filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/**
 * Sends the invoice with what this browser made or decrypted for this one
 * e-mail: a sealed invoice's PDF/ISDOC (made above) and decrypted
 * attachments, in one request. They pass through the server once; the user
 * said yes to that in the send dialog. Returns the backend's answer.
 */
export async function sendWithSealedFiles(
  invoiceId: string,
  files: { pdf?: RenderedDocument; isdoc?: RenderedDocument; attachments?: File[] }
): Promise<unknown> {
  const form = new FormData();
  if (files.pdf) form.append('pdf', files.pdf.blob, files.pdf.filename);
  if (files.isdoc) form.append('isdoc', files.isdoc.blob, files.isdoc.filename);
  for (const file of files.attachments ?? []) form.append('files', file, file.name);
  const res = await fetch(`/api/invoices/${invoiceId}/send-with-files`, { method: 'POST', body: form });
  const body = (await res.json().catch(() => null)) as { message?: unknown; error?: unknown } | null;
  if (!res.ok) {
    const nested = body?.message && typeof body.message === 'object' ? (body.message as { error?: unknown }).error : undefined;
    const code = [body?.message, nested, body?.error].find((v): v is string => typeof v === 'string');
    throw new DocumentError(code ?? 'send_failed');
  }
  return body;
}
