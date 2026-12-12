/*
 * The invoice PDF layout, shared by the backend (Node pdfkit) and the
 * browser (pdfkit's standalone build). Everything that needs the database,
 * the company settings or a QR library is resolved by the backend into an
 * `InvoicePdfModel` first (apps/backend/src/invoices/invoice-pdf.service.ts);
 * this module only draws it. That split is what lets "Důvěrný režim" print
 * a sealed invoice in the browser: the server builds the model with the
 * encrypted texts left as envelopes, the browser opens them and renders the
 * same layout. pdfkit is passed in, so neither build is imported here.
 */
import { BRAND_MARK_PNG_BASE64 } from './brand-mark.js';
import { isSealed } from './vault/confidential.js';
import { fillTemplate } from './fill-template.js';
import type { SealedQrInvoicePlan, SealedSpaydParams } from './vault-payments.js';
import { embedHybridInvoiceXml, hybridPdfOptions, type HybridInvoiceAttachment } from './factur-x.js';
import type { SwissQrSlipTexts } from './swiss-qr-bill.js';
import { pdfTemplateOf, type InvoicePdfStyle, type PdfTemplate } from './invoice-pdf-style.js';

/** Joins two label sets for a bilingual PDF; the renderer splits on it where space is tight. */
export const BILINGUAL_SEPARATOR = ' / ';

/** Puts each language on its own line (narrow table headers, the total box). */
const stacked = (label: string) => label.replace(BILINGUAL_SEPARATOR, '\n');

const MUTED = '#6b7280';
const BRAND_MARK = `data:image/png;base64,${BRAND_MARK_PNG_BASE64}`;

/** Labels the layout itself prints; the backend resolves them in the document's language(s). */
export interface InvoicePdfLabels {
  supplier: string;
  customer: string;
  description: string;
  quantity: string;
  unitPrice: string;
  discount: string;
  vat: string;
  total: string;
  vatRecap: string;
  paidSoFar: string;
  remaining: string;
}

export interface InvoicePdfParty {
  name: string;
  /** Lines under the name; `width` only where the original layout wrapped at a fixed width. */
  lines: { text: string; width?: number }[];
}

/** One table row, with every number already formatted by the backend. */
export interface InvoicePdfItem {
  /** May be a `enc:v1:` envelope until the browser opens it. */
  description: string;
  code: string | null;
  quantity: string;
  unitPrice: string;
  discount: string;
  vatRate: string;
  total: string;
}

export type InvoicePdfQrSlot = { label: string; png: string } | { label: string; pending: string };

/**
 * Everything the layout draws. Plain JSON, so it travels to the browser.
 * Images are `data:` URLs. Only `noteAbove`, `notes.noteBelow` and the item
 * descriptions can be sealed; `vars` fills their `{…}` placeholders.
 */
export interface InvoicePdfModel {
  /**
   * The script font the document needs besides DejaVu ('ja', 'th'), for a
   * renderer that fetches its fonts itself (the browser); null or absent: DejaVu.
   */
  fontScript?: string | null;
  version: 1;
  info: { title: string; creator: string | null };
  title: string;
  number: string;
  accent: string;
  tint: string;
  logo: string | null;
  stamp: { text: string; color: string } | null;
  labels: InvoicePdfLabels;
  supplier: InvoicePdfParty;
  customer: InvoicePdfParty;
  rows: { left: [string, string][]; right: [string, string][] };
  noteAbove: string | null;
  vars: Record<string, string>;
  table: { showVat: boolean; lumpSum: boolean; hasDiscount: boolean; items: InvoicePdfItem[] };
  totals: {
    showVat: boolean;
    byRate: { base: string; amount: string; vat: string }[];
    label: string;
    amount: string;
    paid: { amount: string; remaining: string } | null;
    fx: string[] | null;
  };
  payment: { rows: [string, string][]; qr: InvoicePdfQrSlot | null; linkQr: { label: string; png: string } | null };
  notes: {
    reverseCharge: string | null;
    proforma: string | null;
    paymentInstructions: string | null;
    noteBelow: string | null;
    issuedBy: string | null;
    /** The legend of a reduced-rate mark on the lines (JP: "※は軽減税率（8%）対象"). */
    reducedRate?: string | null;
  };
  credit: { text: string; url: string } | null;
  watermark: { stamp: string; footer: string } | null;
  /**
   * Present when the amounts are sealed (category "amounts"): the table and
   * totals then hold placeholders, and `fillSealedPdfAmounts` writes the real
   * numbers from the opened envelopes. The renderer refuses a model that
   * still has it, so a placeholder 0 never prints as the amount.
   */
  sealedAmounts?: SealedPdfAmounts;
  /** The Swiss QR-bill (payment part with receipt) at the foot of the last page; CH and LI companies only. */
  swissQrBill?: InvoicePdfSwissQrBill | null;
  /**
   * Template and font family (invoice-pdf-style.ts). Absent or null: the
   * classic layout in DejaVu Sans, exactly as before templates existed. The
   * font family only tells a renderer that fetches its fonts which files to
   * load; the layout draws in whatever `PdfFonts` it is given.
   */
  style?: InvoicePdfStyle | null;
}

/**
 * The slip texts (`swissQrSlipTexts`) plus the Swiss QR Code as a module
 * matrix, row by row, "1" = dark. The matrix is drawn as vectors, which the
 * guidelines ask for (chapter 6.4), and stays plain JSON for the browser.
 */
export interface InvoicePdfSwissQrBill extends Omit<SwissQrSlipTexts, 'amount'> {
  amount: string;
  qr: { size: number; modules: string };
}

/** JSON-safe payment-code inputs without the amount, which only the browser knows. */
export type SealedPdfQrPlan =
  | {
      kind: 'spayd';
      label: string;
      params: SealedSpaydParams;
    }
  | {
      /** A standalone QR Faktura, for a document the code does not ask to pay. */
      kind: 'invoice';
      label: string;
      params: SealedQrInvoicePlan;
    }
  | {
      kind: 'pay_by_square';
      label: string;
      params: {
        iban: string;
        bic?: string;
        currency: string;
        variableSymbol?: string;
        dueDate?: string;
        message?: string;
        invoiceId?: string;
        beneficiaryName: string;
        beneficiaryStreet?: string;
        beneficiaryCity?: string;
      };
    };

export interface SealedPdfAmounts {
  currency: string;
  reverseCharge: boolean;
  /** One envelope per table row, in the table's order. */
  items: string[];
  units: (string | null)[];
  /** VAT payer: the VAT column shows even when every rate is 0. */
  vatPayer: boolean;
  /** Not a quote and not cancelled: a positive total then asks for payment. */
  mayAskForPayment: boolean;
  quote: boolean;
  paid: boolean;
  labels: { base: string; vat: string; total: string; totalToPay: string; totalQuote: string };
  /** Foreign currency: the rate line as printed and the labels of the two home-currency lines. */
  fx: { rateLine: string; rate: number; home: string; vatInHome: string; totalInHome: string } | null;
  /** The payment code to draw once the amount is known; null when the document gets none. */
  qr: SealedPdfQrPlan | null;
  /** QR Faktura alone, drawn when no payment code is (paid, nothing due, not a transfer). */
  invoiceQr?: Extract<SealedPdfQrPlan, { kind: 'invoice' }> | null;
  /** The payments so far, sealed under the document key (vault-payments.ts), oldest first. */
  payments?: string[];
}

/** A TrueType font as a path (Node) or its bytes (browser). */
export type PdfFontSource = string | ArrayBuffer | Uint8Array;
export interface PdfFonts {
  regular: PdfFontSource;
  bold: PdfFontSource;
  /**
   * The Latin font for a document whose body font is a script font (Noto
   * Sans JP, Sarabun). Those lack letters like Ř or Č, so a text the body
   * font cannot draw but this one can (a Czech buyer's name on a Japanese
   * invoice) is drawn in this one instead of printing empty boxes.
   */
  fallback?: { regular: PdfFontSource; bold: PdfFontSource };
}

const THAI = /[฀-๿]/;

type Segmenter = { segment(text: string): Iterable<{ segment: string }> };
let thaiSegmenter: Segmenter | null | undefined;
/** Thai word segmentation, or null where Intl.Segmenter is missing (old browsers). */
function thaiWords(): Segmenter | null {
  if (thaiSegmenter === undefined) {
    const Seg = (Intl as unknown as { Segmenter?: new (lang: string, o: object) => Segmenter }).Segmenter;
    thaiSegmenter = Seg ? new Seg('th', { granularity: 'word' }) : null;
  }
  return thaiSegmenter;
}

/**
 * Thai has no spaces between words, and pdfkit's line breaker sees a Thai
 * sentence as one long word, so it broke lines in the middle of words and
 * could part a vowel mark from its consonant. U+200B would mark the breaks,
 * but Sarabun has no glyph for it and prints a box. So the lines are broken
 * here, at the word boundaries Intl.Segmenter finds, and handed to pdfkit
 * already wrapped.
 */
export function wrapThaiText(text: string, width: number, measure: (s: string) => number): string {
  const words = thaiWords();
  if (!words || !THAI.test(text)) return text;
  return text
    .split('\n')
    .map((para) => {
      const lines: string[] = [];
      let line = '';
      for (const { segment } of words.segment(para)) {
        if (line && measure(line + segment) > width) {
          lines.push(line.trimEnd());
          line = segment.trimStart();
        } else {
          line += segment;
        }
      }
      lines.push(line);
      return lines.join('\n');
    })
    .join('\n');
}

/** The pdfkit `PDFDocument` class, from `pdfkit` on the server or `pdfkit/js/pdfkit.standalone` in the browser. */
export type PdfDocumentClass = new (options?: object) => unknown;

type Doc = PDFKit.PDFDocument;

/**
 * Whether a note already says the customer pays the VAT. Invoices imported
 * from BitFaktura carry "Daň odvede zákazník … / Reverse charge" in their own
 * note, and printing our line on top of it showed the same thing twice.
 */
export function mentionsReverseCharge(note: string | null | undefined): boolean {
  if (!note) return false;
  const text = note.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  return /dan odvede zakaznik|prenesen\w* danov|reverse[ -]?charge/.test(text);
}

/** The texts of a model that "Důvěrný režim" may have sealed. */
export function sealableModelTexts(model: InvoicePdfModel): (string | null)[] {
  return [model.noteAbove, model.notes.noteBelow, ...model.table.items.map((i) => i.description)];
}

/**
 * An envelope anywhere in a text. The buyer block (category "contacts")
 * prints envelopes inside composed lines such as "PSČ město" or
 * "Kontaktní osoba: …", so whole-string checks are not enough there.
 */
const ENVELOPE_IN_TEXT = /enc:v1:[A-Za-z0-9+/]{16}:[A-Za-z0-9+/]+={0,2}(?::[A-Za-z0-9+/]{16}:[A-Za-z0-9+/]{64})?/g;

const customerTexts = (model: InvoicePdfModel): string[] =>
  model.customer ? [model.customer.name, ...model.customer.lines.map((l) => l.text)] : [];

const holdsEnvelope = (v: string | null) => !!v && (isSealed(v) || new RegExp(ENVELOPE_IN_TEXT.source).test(v));

/** `text` with every envelope in it replaced by `fn(envelope)`, for composed lines like the buyer block's. */
export function replaceEnvelopes(text: string, fn: (envelope: string) => string): string {
  return text.replace(new RegExp(ENVELOPE_IN_TEXT.source, 'g'), (m) => fn(m));
}

/** The model with every sealed text replaced by `open(text)`; plain texts pass through. */
export async function openInvoicePdfModel(model: InvoicePdfModel, open: (value: string) => Promise<string>): Promise<InvoicePdfModel> {
  const opened = async (v: string | null) => (v && isSealed(v) ? open(v) : v);
  const openedIn = async (text: string) => {
    let out = '';
    let at = 0;
    for (const m of text.matchAll(ENVELOPE_IN_TEXT)) {
      out += text.slice(at, m.index) + (await open(m[0]));
      at = m.index + m[0].length;
    }
    return out + text.slice(at);
  };
  return {
    ...model,
    noteAbove: await opened(model.noteAbove),
    notes: { ...model.notes, noteBelow: await opened(model.notes.noteBelow) },
    table: { ...model.table, items: await Promise.all(model.table.items.map(async (i) => ({ ...i, description: (await opened(i.description)) ?? '' }))) },
    ...(model.customer
      ? {
          customer: {
            name: await openedIn(model.customer.name),
            lines: await Promise.all(model.customer.lines.map(async (l) => ({ ...l, text: await openedIn(l.text) }))),
          },
        }
      : {}),
  };
}

/** A pdfkit document collecting its bytes, with the body fonts registered (Helvetica without them). */
export function startPdfDoc(PDFDocument: PdfDocumentClass, options: object, fonts: PdfFonts | null) {
  const doc = new PDFDocument(options) as Doc;
  if (fonts) {
    doc.registerFont('Body', fonts.regular as never);
    doc.registerFont('Body-Bold', fonts.bold as never);
    if (fonts.fallback) withFallbackFont(doc, fonts.fallback);
  }
  const chunks: Uint8Array[] = [];
  doc.on('data', (chunk: Uint8Array) => chunks.push(chunk));
  const finished = new Promise<Uint8Array>((resolve, reject) => {
    doc.on('end', () => {
      const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
      let at = 0;
      for (const c of chunks) {
        out.set(c, at);
        at += c.length;
      }
      resolve(out);
    });
    doc.on('error', reject);
  });
  return { doc, finished, regular: fonts ? 'Body' : 'Helvetica', bold: fonts ? 'Body-Bold' : 'Helvetica-Bold' };
}

type TextOptions = { width?: number; lineBreak?: boolean } & Record<string, unknown>;
type FontkitFont = { hasGlyphForCodePoint(cp: number): boolean };

/**
 * Patches `doc.font`, `doc.text` and `doc.widthOfString` so a text the body
 * font has no glyphs for, but the fallback has, is set in the fallback, and
 * Thai text is wrapped at word boundaries. Mixed text that neither font
 * covers alone stays in the body font: the script is what matters there.
 */
function withFallbackFont(doc: Doc, fallback: NonNullable<PdfFonts['fallback']>): void {
  doc.registerFont('Fallback', fallback.regular as never);
  doc.registerFont('Fallback-Bold', fallback.bold as never);
  const d = doc as unknown as {
    font(name: unknown, ...rest: unknown[]): Doc;
    text(text: unknown, ...rest: unknown[]): Doc;
    widthOfString(text: string, options?: object): number;
    heightOfString(text: string, options?: { width?: number; lineBreak?: boolean }): number;
    _font?: { font?: FontkitFont };
    x: number;
  };
  const font = d.font.bind(doc);
  const text = d.text.bind(doc);
  const widthOf = d.widthOfString.bind(doc);
  const heightOf = d.heightOfString.bind(doc);
  let current: unknown = null;
  const covers = (s: string) => {
    const fk = d._font?.font;
    if (!fk?.hasGlyphForCodePoint) return true;
    for (const ch of s) {
      const cp = ch.codePointAt(0)!;
      if (cp > 0x20 && !fk.hasGlyphForCodePoint(cp)) return false;
    }
    return true;
  };
  /** Runs `fn` in the fallback when the body font cannot draw `s` and the fallback can. */
  const inBestFont = <T>(s: string, fn: () => T): T => {
    if ((current !== 'Body' && current !== 'Body-Bold') || covers(s)) return fn();
    const body = current;
    font(body === 'Body' ? 'Fallback' : 'Fallback-Bold');
    const fallbackCovers = covers(s);
    if (!fallbackCovers) font(body);
    try {
      return fn();
    } finally {
      if (fallbackCovers) font(body);
    }
  };
  d.font = (name, ...rest) => {
    current = name;
    return font(name, ...rest);
  };
  /** Thai `s` as it is drawn: SARA AM spelled out and the lines broken at words. */
  const thai = (s: string, width: number | undefined, x: number, lineBreak: unknown): string => {
    if (!THAI.test(s)) return s;
    const spelled = spellOutSaraAm(s);
    if (lineBreak === false) return spelled;
    const w = width ?? doc.page.width - x - doc.page.margins.right;
    // pdfkit measures each line with its "\n", which Sarabun draws as a
    // non-zero .notdef: a line that fits only without it got split again.
    return inBestFont(spelled, () => wrapThaiText(spelled, w, (t) => widthOf(`${t}\n`)));
  };
  d.widthOfString = (s, options) => inBestFont(String(s), () => widthOf(s, options));
  d.heightOfString = (value, options) => {
    const s = thai(String(value), options?.width, d.x, options?.lineBreak);
    return inBestFont(s, () => heightOf(s, options));
  };
  d.text = (value, ...rest) => {
    if (typeof value !== 'string') return text(value, ...rest);
    const options = (rest.find((a) => a && typeof a === 'object') ?? {}) as TextOptions;
    const s = thai(value, options.width, typeof rest[0] === 'number' ? rest[0] : d.x, options.lineBreak);
    return inBestFont(s, () => text(s, ...rest));
  };
}

/**
 * U+0E33 SARA AM as NIKHAHIT + SARA AA, the sequence Sarabun's ccmp turns
 * it into anyway. pdfkit maps each glyph to the text of its first use, so
 * the decomposed AA glyph copied out as "ำา", or as nothing when SARA AM
 * came before any plain SARA AA. Spelled out, both glyphs map to
 * themselves and copy as the NFKC form of the same word.
 */
export function spellOutSaraAm(s: string): string {
  return s.replace(/\u0E33/g, '\u0E4D\u0E32');
}

/**
 * Draws the invoice. Refuses a model that still holds an envelope: the
 * ciphertext must never end up printed as if it were the text.
 */
export async function renderInvoicePdf(
  PDFDocument: PdfDocumentClass,
  model: InvoicePdfModel,
  fonts: PdfFonts | null,
  hybrid?: HybridInvoiceAttachment,
): Promise<Uint8Array> {
  if ([...sealableModelTexts(model), ...customerTexts(model)].some(holdsEnvelope)) throw new Error('confidential_content');
  if (model.sealedAmounts) throw new Error('confidential_content');
  // PDF/A embeds every font; the built-in Helvetica is not embedded.
  if (hybrid && !fonts) throw new Error('hybrid_pdf_needs_fonts');
  const { doc, finished, regular, bold } = startPdfDoc(
    PDFDocument,
    {
      size: 'A4',
      margin: 50,
      bufferPages: true,
      ...(hybrid
        ? hybridPdfOptions(model.info)
        : { info: { Title: model.info.title, ...(model.info.creator ? { Creator: model.info.creator } : {}) } }),
    },
    fonts,
  );
  const f = { regular, bold };
  const fill = (text: string | null) => (text ? fillTemplate(text, model.vars) : text);
  const look = LOOKS[pdfTemplateOf(model.style?.template)];

  renderHeader(doc, f, model, look);
  if (model.noteAbove) {
    doc.font(regular).fontSize(look.tableSize).fillColor('black').text(fill(model.noteAbove) ?? '', 50, doc.y, { width: 500 });
    doc.moveDown(0.8);
  }
  renderLineItemsTable(doc, f, model, look);
  const totalsTop = renderTotals(doc, f, model, look);
  renderPaymentBlock(doc, f, model.payment, totalsTop, look);
  renderFooterNotes(doc, f, model, fill, look);
  let slipPage: number | null = null;
  if (model.swissQrBill) {
    if (doc.y > doc.page.height - SLIP_HEIGHT - 34) doc.addPage();
    slipPage = doc.bufferedPageRange().start + doc.bufferedPageRange().count - 1;
    drawSwissQrBill(doc, model.swissQrBill);
  }
  if (look.sideBand) drawSideBand(doc, model.accent, slipPage);
  if (model.credit) drawBrandCredit(doc, model.credit, regular, slipPage);
  if (model.watermark) drawWatermark(doc, model.watermark, regular);
  if (hybrid) embedHybridInvoiceXml(doc, hybrid);

  doc.end();
  return finished;
}

/**
 * A plain A4 letter: a bold title and paragraphs separated by blank lines,
 * with the same font and footer credit as the invoices.
 */
export async function renderLetterPdf(
  PDFDocument: PdfDocumentClass,
  input: { title: string; body: string; creator: string; credit: { text: string; url: string } },
  fonts: PdfFonts | null,
): Promise<Uint8Array> {
  const { doc, finished, regular, bold } = startPdfDoc(
    PDFDocument,
    { size: 'A4', margin: 60, bufferPages: true, info: { Title: input.title, Creator: input.creator } },
    fonts,
  );
  const width = doc.page.width - 120;
  doc.font(bold).fontSize(15).fillColor('black').text(input.title, 60, 60, { width });
  doc.moveDown(1.2);
  doc.font(regular).fontSize(10.5);
  for (const paragraph of input.body.replace(/\r\n/g, '\n').split(/\n{2,}/)) {
    doc.text(paragraph.trim(), { width, lineGap: 2 });
    doc.moveDown(0.8);
  }
  drawBrandCredit(doc, input.credit, regular);
  doc.end();
  return finished;
}

type Fonts = { regular: string; bold: string };

/** A colour of a look: a literal, or the document's accent or tint. */
type LookColor = string | 'accent' | 'tint';

/**
 * What a template changes. Positions and column widths stay those of the
 * classic layout, so every template fits the same content into the same
 * room; only type sizes, colours, rules and decoration differ. The classic
 * look holds exactly the values the layout used before, and the drawing
 * code issues the same pdfkit calls for it, so its PDFs stay byte for byte
 * the same (a test pins that).
 */
interface Look {
  titleSize: number;
  titleColor: LookColor;
  titleSpacing: number;
  numberSize: number;
  /** A band across the top of the first page with the title, the number and the amount due. */
  headerBand: boolean;
  /** A band down the left edge of every page. */
  sideBand: boolean;
  logo: { y: number; fit: [number, number] };
  stamp: { size: number; y: number; yWithLogo: number };
  partyTop: number;
  partyLabel: LookColor;
  partyNameSize: number;
  partyLineSize: number;
  /** Two hairlines in the accent between the title and the parties. */
  doubleRule: boolean;
  rowSize: number;
  rowMin: number;
  rowRule: LookColor;
  tableHead: { fill: LookColor | null; text: LookColor; rules: LookColor | null };
  tableSize: number;
  codeSize: number;
  rowGap: number;
  rowRuleColor: string;
  /** The total box: filled with the tint, filled with the accent, an accent outline, or an accent rule above. */
  total: 'tint' | 'solid' | 'outline' | 'line';
  qrSize: number;
  noteSize: number;
}

const CLASSIC: Look = {
  titleSize: 18,
  titleColor: 'accent',
  titleSpacing: 0,
  numberSize: 11,
  headerBand: false,
  sideBand: false,
  logo: { y: 40, fit: [150, 50] },
  stamp: { size: 14, y: 56, yWithLogo: 88 },
  partyTop: 105,
  partyLabel: MUTED,
  partyNameSize: 10,
  partyLineSize: 9,
  doubleRule: false,
  rowSize: 9,
  rowMin: 14,
  rowRule: '#e5e7eb',
  tableHead: { fill: '#f3f4f6', text: MUTED, rules: null },
  tableSize: 9,
  codeSize: 7.5,
  rowGap: 7,
  rowRuleColor: '#f3f4f6',
  total: 'tint',
  qrSize: 90,
  noteSize: 8.5,
};

const LOOKS: Record<PdfTemplate, Look> = {
  classic: CLASSIC,
  // A coloured band down the left edge, accent labels, a solid total box.
  modern: {
    ...CLASSIC,
    titleSize: 20,
    sideBand: true,
    partyLabel: 'accent',
    tableHead: { fill: 'tint', text: 'accent', rules: null },
    total: 'solid',
  },
  // Black and white with hairlines; the accent only in the total.
  minimal: {
    ...CLASSIC,
    titleSize: 16,
    titleColor: 'black',
    rowRule: '#f3f4f6',
    tableHead: { fill: null, text: MUTED, rules: '#d1d5db' },
    total: 'line',
  },
  // Spaced title, accent hairlines, an outlined total; goes well with the serif.
  elegant: {
    ...CLASSIC,
    titleSpacing: 1,
    doubleRule: true,
    partyLabel: 'accent',
    tableHead: { fill: null, text: 'accent', rules: 'accent' },
    total: 'outline',
  },
  // A full-width accent band with the title and the amount due in white.
  bold: {
    ...CLASSIC,
    titleSize: 20,
    titleColor: '#ffffff',
    headerBand: true,
    stamp: { size: 14, y: 120, yWithLogo: 120 },
    partyTop: 140,
    tableHead: { fill: 'accent', text: '#ffffff', rules: null },
    total: 'solid',
  },
  // Smaller type and tighter rows, so more fits on one page.
  compact: {
    ...CLASSIC,
    titleSize: 15,
    numberSize: 10,
    logo: { y: 40, fit: [150, 36] },
    stamp: { size: 12, y: 52, yWithLogo: 78 },
    partyTop: 95,
    partyNameSize: 9,
    partyLineSize: 8,
    rowSize: 8,
    rowMin: 12,
    tableSize: 8,
    codeSize: 7,
    rowGap: 4,
    qrSize: 72,
    noteSize: 7.5,
  },
};

const colorOf = (c: LookColor, m: InvoicePdfModel) => (c === 'accent' ? m.accent : c === 'tint' ? m.tint : c);

const BAND_HEIGHT = 80;
const STRIP_HEIGHT = 32;

/**
 * The "bold" header: an accent band across the page with the title and
 * number, the logo on a white card, and under it a tinted strip with the
 * amount due.
 */
function renderHeaderBand(doc: Doc, f: Fonts, m: InvoicePdfModel, look: Look): boolean {
  doc.rect(0, 0, doc.page.width, BAND_HEIGHT).fill(m.accent);
  doc.rect(0, BAND_HEIGHT, doc.page.width, STRIP_HEIGHT).fill(m.tint);
  doc.font(f.bold).fontSize(look.titleSize).fillColor('#ffffff').text(m.title, 50, 22, { width: 340 });
  doc.font(f.regular).fontSize(look.numberSize).fillColor('#ffffff').text(m.number, 50, doc.y + 2, { width: 340 });
  let hasLogo = false;
  if (m.logo) {
    try {
      doc.roundedRect(405, 14, 140, 52, 4).fill('#ffffff');
      doc.image(m.logo, 413, 20, { fit: [124, 40], align: 'center', valign: 'center' });
      hasLogo = true;
    } catch {
      hasLogo = false;
    }
  }
  // What is left to pay when something is paid already, else the total.
  const due = m.totals.paid ? { label: m.labels.remaining, amount: m.totals.paid.remaining } : { label: m.totals.label, amount: m.totals.amount };
  const bilingual = due.label.includes(BILINGUAL_SEPARATOR);
  doc
    .font(f.bold)
    .fontSize(bilingual ? 8 : 10)
    .fillColor(m.accent)
    .text(stacked(due.label), 50, BAND_HEIGHT + (bilingual ? 7 : 11), { width: 240 });
  doc.fontSize(16).text(due.amount, 295, BAND_HEIGHT + 8, { width: 250, align: 'right' });
  return hasLogo;
}

function renderHeader(doc: Doc, f: Fonts, m: InvoicePdfModel, look: Look): void {
  let hasLogo = false;
  if (look.headerBand) {
    hasLogo = renderHeaderBand(doc, f, m, look);
  } else {
    doc
      .font(f.bold)
      .fontSize(look.titleSize)
      .fillColor(colorOf(look.titleColor, m))
      .text(m.title, 50, 50, ...(look.titleSpacing ? [{ characterSpacing: look.titleSpacing }] : []));
    doc.font(f.regular).fontSize(look.numberSize).fillColor('black').text(m.number, 50, doc.y + 2);

    // Company logo, top right (idea from faktorio, MIT © Jiri Spac). A broken
    // image must never block the invoice, so failures just skip it.
    if (m.logo) {
      try {
        doc.image(m.logo, 395, look.logo.y, { fit: look.logo.fit, align: 'right' });
        hasLogo = true;
      } catch {
        hasLogo = false;
      }
    }
  }
  if (m.stamp) {
    doc
      .font(f.bold)
      .fontSize(look.stamp.size)
      .fillColor(m.stamp.color)
      .text(m.stamp.text, 350, hasLogo ? look.stamp.yWithLogo : look.stamp.y, { width: 200, align: 'right' });
  }
  if (look.doubleRule) {
    doc.save().lineWidth(0.5).strokeColor(m.accent);
    doc.moveTo(50, look.partyTop - 12).lineTo(545, look.partyTop - 12).stroke();
    doc.moveTo(50, look.partyTop - 9.5).lineTo(545, look.partyTop - 9.5).stroke();
    doc.restore();
  }

  const startY = look.partyTop;
  const right = 310;
  const party = (label: string, p: InvoicePdfParty, x: number) => {
    doc.font(f.bold).fontSize(8).fillColor(colorOf(look.partyLabel, m)).text(label.toUpperCase(), x, startY);
    doc.font(f.bold).fontSize(look.partyNameSize).fillColor('black').text(p.name, x, doc.y + 2, { width: 240 });
    doc.font(f.regular).fontSize(look.partyLineSize);
    for (const line of p.lines) {
      if (line.width) doc.text(line.text, x, doc.y, { width: line.width });
      else doc.text(line.text, x);
    }
    return doc.y;
  };
  const leftEnd = party(m.labels.supplier, m.supplier, 50);
  const rightEnd = party(m.labels.customer, m.customer, right);

  // Dates (left) and payment details (right).
  let y = Math.max(leftEnd, rightEnd) + 18;
  doc.moveTo(50, y - 8).lineTo(545, y - 8).strokeColor(colorOf(look.rowRule, m)).stroke();
  const rows = Math.max(m.rows.left.length, m.rows.right.length);
  for (let i = 0; i < rows; i++) {
    // A long IBAN or custom-field value wraps, so the row grows to its tallest cell.
    let height = look.rowMin;
    for (const [x, row] of [
      [50, m.rows.left[i]],
      [right, m.rows.right[i]],
    ] as const) {
      if (!row) continue;
      doc.font(f.regular).fontSize(look.rowSize).fillColor(MUTED).text(row[0], x, y, { width: 105 });
      const labelHeight = doc.heightOfString(row[0], { width: 105 });
      doc.font(f.bold).fillColor('black').text(row[1], x + 105, y, { width: 135 });
      height = Math.max(height, labelHeight + 3, doc.heightOfString(row[1], { width: 135 }) + 3);
    }
    y += height;
  }
  doc.y = y + 12;
  doc.x = 50;
}

function renderLineItemsTable(doc: Doc, f: Fonts, m: InvoicePdfModel, look: Look): void {
  const { showVat, lumpSum, hasDiscount, items } = m.table;
  const t = m.labels;
  // Without the VAT column the description takes its 40pt, without quantity and unit price all the room.
  const shift = showVat ? 0 : 40;
  const columns = {
    description: { x: 50, width: lumpSum ? 405 : (hasDiscount ? 185 : 225) + shift },
    quantity: { x: (hasDiscount ? 235 : 275) + shift, width: 60 },
    unitPrice: { x: (hasDiscount ? 300 : 335) + shift, width: hasDiscount ? 75 : 80 },
    discount: { x: 375 + shift, width: 40 },
    vatRate: { x: 415, width: 40 },
    lineTotal: { x: 455, width: 90 },
  };

  // Bilingual labels go on two lines, so the header band grows.
  const twoLine = t.description.includes(BILINGUAL_SEPARATOR);
  const head = look.tableHead;
  const header = (top: number) => {
    const height = twoLine ? 27 : 18;
    if (head.fill) doc.rect(50, top - 4, 495, height).fill(colorOf(head.fill, m));
    if (head.rules) {
      doc.save().lineWidth(0.6).strokeColor(colorOf(head.rules, m));
      doc.moveTo(50, top - 4).lineTo(545, top - 4).stroke();
      doc.moveTo(50, top - 4 + height).lineTo(545, top - 4 + height).stroke();
      doc.restore();
    }
    doc.font(f.bold).fontSize(8).fillColor(colorOf(head.text, m));
    doc.text(stacked(t.description), columns.description.x + 4, top);
    if (!lumpSum) {
      doc.text(stacked(t.quantity), columns.quantity.x, top, { width: columns.quantity.width, align: 'right' });
      doc.text(stacked(t.unitPrice), columns.unitPrice.x, top, { width: columns.unitPrice.width, align: 'right' });
    }
    if (hasDiscount) doc.text(stacked(t.discount), columns.discount.x, top, { width: columns.discount.width, align: 'right' });
    if (showVat) doc.text(stacked(t.vat), columns.vatRate.x, top, { width: columns.vatRate.width, align: 'right' });
    doc.text(stacked(t.total), columns.lineTotal.x, top, { width: columns.lineTotal.width - 4, align: 'right' });
    return top + (twoLine ? 29 : 20);
  };

  let y = header(doc.y + 4);
  doc.font(f.regular).fontSize(look.tableSize).fillColor('black');
  for (const item of items) {
    const descHeight = doc.heightOfString(item.description, { width: columns.description.width - 4 }) + (item.code ? 10 : 0);
    if (y + descHeight > 760) {
      doc.addPage();
      y = header(60);
      doc.font(f.regular).fontSize(look.tableSize).fillColor('black');
    }
    doc.text(item.description, columns.description.x + 4, y, { width: columns.description.width - 4 });
    if (item.code) {
      doc.fontSize(look.codeSize).fillColor(MUTED).text(item.code, columns.description.x + 4, doc.y, { width: columns.description.width - 4 });
      doc.fontSize(look.tableSize).fillColor('black');
    }
    if (!lumpSum) {
      doc.text(item.quantity, columns.quantity.x, y, { width: columns.quantity.width, align: 'right' });
      doc.text(item.unitPrice, columns.unitPrice.x, y, { width: columns.unitPrice.width, align: 'right' });
    }
    if (hasDiscount) doc.text(item.discount, columns.discount.x, y, { width: columns.discount.width, align: 'right' });
    if (showVat) doc.text(item.vatRate, columns.vatRate.x, y, { width: columns.vatRate.width, align: 'right' });
    doc.text(item.total, columns.lineTotal.x, y, { width: columns.lineTotal.width - 4, align: 'right' });
    y += Math.max(descHeight, look.tableSize + 2) + look.rowGap;
    doc.moveTo(50, y - 4).lineTo(545, y - 4).strokeColor(look.rowRuleColor).stroke();
  }
  doc.y = y + 6;
}

function renderTotals(doc: Doc, f: Fonts, m: InvoicePdfModel, look: Look): number {
  const t = m.labels;
  const totals = m.totals;
  if (doc.y > 650) doc.addPage();
  const x = 300;
  let y = doc.y;
  const top = y;
  if (totals.showVat) {
    doc.font(f.bold).fontSize(8).fillColor(MUTED).text(t.vatRecap.toUpperCase(), x, y);
    y += 14;
  }
  doc.font(f.regular).fontSize(9).fillColor('black');
  for (const entry of totals.showVat ? totals.byRate : []) {
    // Bilingual labels can wrap, so each row grows to its tallest cell.
    const cells: Array<[string, number, number, 'left' | 'right']> = [
      [entry.base, x, 80, 'left'],
      [entry.amount, x + 80, 80, 'right'],
      [entry.vat, x + 160, 85, 'right'],
    ];
    let height = 13;
    for (const [text, cx, width, align] of cells) {
      doc.text(text, cx, y, { width, align });
      height = Math.max(height, doc.heightOfString(text, { width }) + 2);
    }
    y += height;
  }
  y += 6;
  // The classic tint box first: its calls are the ones the layout always made.
  if (look.total === 'tint') doc.rect(x, y - 4, 245, 26).fill(m.tint);
  else if (look.total === 'solid') doc.rect(x, y - 4, 245, 26).fill(m.accent);
  else if (look.total === 'outline') doc.save().lineWidth(0.75).rect(x, y - 4, 245, 26).strokeColor(m.accent).stroke().restore();
  else doc.save().lineWidth(1.5).moveTo(x, y - 4).lineTo(x + 245, y - 4).strokeColor(m.accent).stroke().restore();
  const bilingual = totals.label.includes(BILINGUAL_SEPARATOR);
  doc
    .font(f.bold)
    .fontSize(bilingual ? 8.5 : 12)
    .fillColor(look.total === 'solid' ? '#ffffff' : look.total === 'line' ? 'black' : m.accent)
    .text(stacked(totals.label), x + 8, bilingual ? y - 1 : y + 3, { width: 120 });
  if (look.total === 'line') doc.fillColor(m.accent);
  doc.fontSize(12).text(totals.amount, x + 110, y + 3, { width: 127, align: 'right' });
  doc.fillColor('black');
  y += 34;
  if (totals.paid) {
    doc.font(f.regular).fontSize(9).fillColor('black');
    doc.text(stacked(t.paidSoFar), x + 8, y, { width: 120 });
    doc.text(totals.paid.amount, x + 110, y, { width: 127, align: 'right' });
    y += t.paidSoFar.includes(BILINGUAL_SEPARATOR) ? 22 : 14;
    doc.font(f.bold).fillColor(m.accent);
    doc.text(stacked(t.remaining), x + 8, y, { width: 120 });
    doc.text(totals.paid.remaining, x + 110, y, { width: 127, align: 'right' });
    doc.fillColor('black');
    y += t.remaining.includes(BILINGUAL_SEPARATOR) ? 26 : 18;
  }
  if (totals.fx) {
    doc.font(f.regular).fontSize(8.5).fillColor(MUTED);
    totals.fx.forEach((line, i) => {
      doc.text(line, x, y, { width: 245 });
      y += i === totals.fx!.length - 1 ? 16 : 12;
    });
    doc.fillColor('black');
  }
  doc.y = y;
  doc.x = 50;
  return top;
}

/**
 * The bank details and the QR code side by side, to the left of the totals
 * block and level with its top (`top`). The rows stack label over value so
 * they fit beside the code without making the block taller than the code.
 */
function renderPaymentBlock(doc: Doc, f: Fonts, payment: InvoicePdfModel['payment'], top: number, look: Look): void {
  const codes = [payment.qr, payment.linkQr].filter((code) => code !== null);
  const rows = payment.rows;
  if (!rows.length && !codes.length) return;
  const size = look.qrSize;
  codes.forEach((code, i) => {
    const cx = 50 + i * (size + 15);
    doc.font(f.bold).fontSize(8).fillColor(MUTED).text(code.label, cx, top, { width: codes.length > 1 ? size + 10 : 240, lineBreak: false });
    if ('png' in code) {
      doc.image(code.png, cx, top + 12, { width: size, height: size });
    } else {
      doc.save().roundedRect(cx, top + 12, size, size, 4).dash(3, { space: 3 }).strokeColor(MUTED).stroke().undash().restore();
      doc.font(f.regular).fontSize(7.5).fillColor(MUTED).text(code.pending, cx + 8, top + 12 + size / 2 - 12, { width: size - 16, align: 'center' });
    }
  });
  // Two codes fill the width beside the totals, so the bank details go under them.
  const below = codes.length > 1;
  const x = codes.length === 1 ? 50 + size + 10 : 50;
  const width = 290 - x;
  let y = below ? top + 12 + size + 10 : codes.length ? top + 14 : top;
  for (const [label, value] of rows) {
    doc.font(f.regular).fontSize(7.5).fillColor(MUTED).text(label, x, y, { width });
    y += doc.heightOfString(label, { width }) + 1;
    doc.font(f.bold).fontSize(9).fillColor('black').text(value, x, y, { width });
    y += doc.heightOfString(value, { width }) + 5;
  }
  doc.fillColor('black');
  doc.y = Math.max(doc.y, y, codes.length ? top + 12 + size + 8 : top);
}

function renderFooterNotes(doc: Doc, f: Fonts, m: InvoicePdfModel, fill: (text: string | null) => string | null, look: Look): void {
  const n = m.notes;
  const notes = [
    n.reducedRate ?? null,
    mentionsReverseCharge(n.noteBelow) ? null : n.reverseCharge,
    n.proforma,
    n.paymentInstructions,
    fill(n.noteBelow),
    n.issuedBy,
  ].filter((note): note is string => !!note);
  if (notes.length === 0) return;
  doc.moveDown(1);
  doc.font(f.regular).fontSize(look.noteSize).fillColor(MUTED);
  for (const note of notes) {
    doc.text(note, 50, doc.y, { width: 495 });
    doc.moveDown(0.4);
  }
  doc.fillColor('black');
}

/** The "modern" band down the left edge of every page; it stops above a Swiss QR-bill, which must stay clear. */
function drawSideBand(doc: Doc, accent: string, slipPage: number | null): void {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    doc.rect(0, 0, 16, i === slipPage ? doc.page.height - SLIP_HEIGHT : doc.page.height).fill(accent);
  }
  doc.fillColor('black');
}

/**
 * One small grey line at the very bottom of every page, the way Fakturoid
 * and iDoklad sign their PDFs. Drawn inside the bottom margin, so the margin
 * is lifted for the moment or pdfkit would start a new page. On the page
 * with a Swiss QR-bill it sits above the slip, which may carry no advertising.
 */
function drawBrandCredit(doc: Doc, credit: { text: string; url: string }, font: string, slipPage: number | null = null): void {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    // Mark + text centred together as one line.
    doc.font(font).fontSize(7.5);
    const mark = 11;
    const width = Math.ceil(doc.widthOfString(credit.text)) + 1;
    const left = 50 + (495 - (mark + 5 + width)) / 2;
    const base = i === slipPage ? doc.page.height - SLIP_HEIGHT + 2 : doc.page.height;
    doc.image(BRAND_MARK, left, base - 31, { width: mark, height: mark });
    // pdfkit needs an explicit width to size the link annotation.
    doc.fillColor('#4b5563').text(credit.text, left + mark + 5, base - 28.5, { width, link: credit.url, lineBreak: false });
    doc.page.margins.bottom = bottom;
  }
  doc.fillColor('black');
}

/**
 * Stamps every buffered page; drawn last so the stamp sits on top. `font` is
 * the body font (it has the Czech diacritics).
 */
function drawWatermark(doc: Doc, mark: { stamp: string; footer: string }, font: string): void {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const { width, height } = doc.page;
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;

    doc.save();
    doc.rotate(-35, { origin: [width / 2, height / 2] });
    // At 35° a line through the centre leaves the page at the side edges, so
    // the page width bounds how long the stamp may be.
    doc.font(font).fontSize(60);
    const room = (0.8 * width) / Math.cos((35 * Math.PI) / 180);
    const size = Math.min(60, (60 * room) / doc.widthOfString(mark.stamp));
    doc.fontSize(size).fillColor('#dc2626').fillOpacity(0.15);
    const w = doc.widthOfString(mark.stamp);
    doc.text(mark.stamp, width / 2 - w / 2, height / 2 - size / 2, { lineBreak: false });
    doc.restore();

    doc.font(font).fontSize(7.5).fillColor('#dc2626').fillOpacity(1);
    doc.text(mark.footer, 50, height - 44, { width: width - 100, align: 'center', lineBreak: false });
    doc.page.margins.bottom = bottom;
  }
  doc.fillColor('black');
}

// Swiss QR-bill layout, SIX Swiss Implementation Guidelines for the QR-bill
// v2.4, chapter 3: receipt 62 × 105 mm on the left, payment part 148 × 105 mm,
// together the full A4 width at the foot of the page; 5 mm margins, the
// QR code 46 × 46 mm, Helvetica in black only (DejaVu is not allowed).
const MM = 72 / 25.4;
const SLIP_HEIGHT = 105 * MM;
const RECEIPT_WIDTH = 62 * MM;
const SLIP_FONT = 'Helvetica';
const SLIP_BOLD = 'Helvetica-Bold';

function drawSwissQrBill(doc: Doc, bill: InvoicePdfSwissQrBill): void {
  const top = doc.page.height - SLIP_HEIGHT;
  const bottom = doc.page.margins.bottom;
  doc.page.margins.bottom = 0;
  doc.save();
  doc.fillColor('black').strokeColor('black');

  // Chapter 3.7: in a PDF the parts are marked by lines with scissors, or the
  // instruction to separate above the line, outside the payment part.
  doc.lineWidth(0.5);
  doc.moveTo(0, top).lineTo(doc.page.width, top).stroke();
  doc.moveTo(RECEIPT_WIDTH, top).lineTo(RECEIPT_WIDTH, doc.page.height).stroke();
  drawScissors(doc, 8 * MM, top, 0);
  drawScissors(doc, RECEIPT_WIDTH, top + 8 * MM, 90);
  doc.font(SLIP_FONT).fontSize(7).fillColor('black');
  doc.text(bill.labels.separate, RECEIPT_WIDTH, top - 10, { width: doc.page.width - RECEIPT_WIDTH, align: 'center', lineBreak: false });

  const margin = 5 * MM;
  // Receipt (chapter 3.6): 11 pt title, 6 pt headings, 8 pt values.
  const rw = RECEIPT_WIDTH - 2 * margin;
  doc.font(SLIP_BOLD).fontSize(11).text(bill.labels.receipt, margin, top + margin, { width: rw, lineBreak: false });
  let y = top + 12 * MM;
  const item = (x: number, width: number, heading: string, values: string[], sizes: [number, number], gap: number) => {
    doc.font(SLIP_BOLD).fontSize(sizes[0]).text(heading, x, y, { width });
    doc.font(SLIP_FONT).fontSize(sizes[1]);
    for (const value of values) doc.text(value, x, doc.y, { width });
    y = doc.y + gap;
  };
  const receipt: [number, number] = [6, 8];
  item(margin, rw, bill.labels.account, [bill.account, ...bill.creditor], receipt, 6);
  if (bill.reference) item(margin, rw, bill.labels.reference, [bill.reference], receipt, 6);
  if (bill.debtor) item(margin, rw, bill.labels.payableBy, bill.debtor, receipt, 6);
  else {
    item(margin, rw, bill.labels.payableByBlank, [], receipt, 0);
    drawCornerBox(doc, margin, y + 1, 52 * MM, 20 * MM);
  }
  drawAmount(doc, bill, margin, top + 68 * MM, 12 * MM, receipt);
  doc.font(SLIP_BOLD).fontSize(6).text(bill.labels.acceptancePoint, margin, top + 82 * MM, { width: rw, align: 'right', lineBreak: false });

  // Payment part (chapter 3.5): 11 pt title, 8 pt headings, 10 pt values.
  const px = RECEIPT_WIDTH + margin;
  doc.font(SLIP_BOLD).fontSize(11).text(bill.labels.paymentPart, px, top + margin, { width: 46 * MM, lineBreak: false });
  drawSwissQrCode(doc, bill.qr, px, top + 17 * MM);
  drawAmount(doc, bill, px, top + 68 * MM, 14 * MM, [8, 10]);
  const ix = RECEIPT_WIDTH + 56 * MM;
  const iw = 148 * MM - 56 * MM - margin;
  const payment: [number, number] = [8, 10];
  y = top + margin;
  item(ix, iw, bill.labels.account, [bill.account, ...bill.creditor], payment, 7);
  if (bill.reference) item(ix, iw, bill.labels.reference, [bill.reference], payment, 7);
  if (bill.message) item(ix, iw, bill.labels.additionalInformation, [bill.message], payment, 7);
  if (bill.debtor) item(ix, iw, bill.labels.payableBy, bill.debtor, payment, 7);
  else {
    item(ix, iw, bill.labels.payableByBlank, [], payment, 0);
    drawCornerBox(doc, ix, y + 2, 65 * MM, 25 * MM);
  }

  doc.restore();
  doc.page.margins.bottom = bottom;
  doc.fillColor('black');
}

/** Currency and amount side by side, headings above the values. */
function drawAmount(doc: Doc, bill: InvoicePdfSwissQrBill, x: number, y: number, amountX: number, sizes: [number, number]): void {
  doc.font(SLIP_BOLD).fontSize(sizes[0]);
  doc.text(bill.labels.currency, x, y, { lineBreak: false });
  doc.text(bill.labels.amount, x + amountX, y, { lineBreak: false });
  const valueY = y + sizes[0] + 3;
  doc.font(SLIP_FONT).fontSize(sizes[1]);
  doc.text(bill.currency, x, valueY, { lineBreak: false });
  doc.text(bill.amount, x + amountX, valueY, { lineBreak: false });
}

/** A blank field for the payer's name and address, marked by its corners (0.75 pt). */
function drawCornerBox(doc: Doc, x: number, y: number, w: number, h: number): void {
  const c = 3 * MM;
  doc.save().lineWidth(0.75).strokeColor('black');
  doc.moveTo(x, y + c).lineTo(x, y).lineTo(x + c, y);
  doc.moveTo(x + w - c, y).lineTo(x + w, y).lineTo(x + w, y + c);
  doc.moveTo(x + w, y + h - c).lineTo(x + w, y + h).lineTo(x + w - c, y + h);
  doc.moveTo(x + c, y + h).lineTo(x, y + h).lineTo(x, y + h - c);
  doc.stroke().restore();
}

/**
 * The Swiss QR Code at 46 × 46 mm (chapter 6.4), dark modules merged into
 * runs per row, with the Swiss cross of 7 × 7 mm in the middle: a white
 * square, black inside it and a white cross in the proportions of the
 * federal coat of arms (arms 6 wide and 7 long on a grid of 32).
 */
function drawSwissQrCode(doc: Doc, qr: { size: number; modules: string }, x: number, y: number): void {
  const side = 46 * MM;
  const cell = side / qr.size;
  for (let row = 0; row < qr.size; row++) {
    let col = 0;
    while (col < qr.size) {
      if (qr.modules[row * qr.size + col] !== '1') {
        col++;
        continue;
      }
      const start = col;
      while (col < qr.size && qr.modules[row * qr.size + col] === '1') col++;
      // A hair of overlap so a viewer's anti-aliasing leaves no seams between rows.
      doc.rect(x + start * cell, y + row * cell, (col - start) * cell, cell + 0.05);
    }
  }
  doc.fill('black');
  const cross = 7 * MM;
  const cx = x + side / 2;
  const cy = y + side / 2;
  doc.rect(cx - cross / 2, cy - cross / 2, cross, cross).fill('white');
  const inner = cross * (18.4 / 19.1);
  doc.rect(cx - inner / 2, cy - inner / 2, inner, inner).fill('black');
  const arm = (inner * 6) / 32;
  const span = (inner * 20) / 32;
  doc.rect(cx - arm / 2, cy - span / 2, arm, span).fill('white');
  doc.rect(cx - span / 2, cy - arm / 2, span, arm).fill('white');
  doc.fillColor('black');
}

/** A small vector scissors over a separation line, centred on (x, y), blades along the line. */
function drawScissors(doc: Doc, x: number, y: number, angle: number): void {
  doc.save();
  doc.translate(x, y).rotate(angle);
  doc.rect(-2.8 * MM, -1.8 * MM, 5.6 * MM, 3.6 * MM).fill('white');
  doc.lineWidth(0.6).strokeColor('black');
  doc.circle(-1.8 * MM, -0.9 * MM, 0.7 * MM).stroke();
  doc.circle(-1.8 * MM, 0.9 * MM, 0.7 * MM).stroke();
  doc.moveTo(-1.2 * MM, -0.5 * MM).lineTo(2.5 * MM, 0.6 * MM).stroke();
  doc.moveTo(-1.2 * MM, 0.5 * MM).lineTo(2.5 * MM, -0.6 * MM).stroke();
  doc.restore();
}
