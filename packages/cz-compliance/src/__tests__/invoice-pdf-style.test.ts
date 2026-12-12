import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bilingualFixture, fixture } from './fixtures/invoice-pdf-model.js';
import {
  contrastOnWhite,
  MIN_ACCENT_CONTRAST,
  PDF_ACCENTS,
  PDF_FONT_FAMILIES,
  PDF_FONT_FAMILY_FILES,
  PDF_TEMPLATES,
  pdfAccentFrom,
  pdfStyleOf,
  pdfTemplateOf,
  pdfFontFamilyOf,
  readableAccent,
  renderInvoicePdf,
  SWISS_QR_LABELS,
  type InvoicePdfModel,
  type PdfFonts,
  type PdfTemplate,
} from '../index.js';

const here = dirname(fileURLToPath(import.meta.url));
const dejavuDir = join(here, '../../../../apps/backend/node_modules/dejavu-fonts-ttf/ttf');
const dejavu: PdfFonts | null = existsSync(join(dejavuDir, 'DejaVuSans.ttf'))
  ? { regular: join(dejavuDir, 'DejaVuSans.ttf'), bold: join(dejavuDir, 'DejaVuSans-Bold.ttf') }
  : null;

const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const render = (model: InvoicePdfModel, fonts: PdfFonts | null = null) => renderInvoicePdf(PDFDocument, model, fonts);

/** pdfkit with a record of every text and image the layout draws. */
let drawn: { texts: string[]; images: string[]; rects: number[][] } = { texts: [], images: [], rects: [] };
const Base = PDFDocument as unknown as new (o?: object) => { text(...a: unknown[]): unknown; image(...a: unknown[]): unknown; rect(...a: number[]): unknown };
class RecordingDocument extends Base {
  constructor(options?: object) {
    super(options);
    drawn = { texts: [], images: [], rects: [] };
  }
  override text(...args: unknown[]) {
    if (typeof args[0] === 'string') drawn.texts.push(args[0]);
    return super.text(...args);
  }
  override rect(...args: number[]) {
    drawn.rects.push(args);
    return super.rect(...args);
  }
  override image(...args: unknown[]) {
    drawn.images.push(String(args[0]).slice(0, 40));
    return super.image(...args);
  }
}

const styled = (template: PdfTemplate, base: InvoicePdfModel = fixture()): InvoicePdfModel => ({ ...base, style: { template, font: 'sans' } });

/** The texts a layout prints, once each, without the line breaks the narrow columns add. */
async function textsOf(model: InvoicePdfModel, fonts: PdfFonts | null = null): Promise<Set<string>> {
  await renderInvoicePdf(RecordingDocument as never, model, fonts);
  return new Set(drawn.texts.map((t) => t.replace(/\n/g, ' / ')));
}

describe('invoice PDF styles', () => {
  beforeEach(() => {
    // pdfkit stamps the creation date into the file.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-12T10:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  // These hashes were taken from the renderer before templates existed. A
  // change here means every existing invoice now prints differently: only
  // update them for a change to the classic layout that is meant.
  it('prints a document without a style exactly as before the templates existed', async () => {
    expect(sha(await render(fixture()))).toBe('3582c596f5693a0c22d0b23100e3734e1fc48adf253a9d8412ab5c02be42b7e5');
    expect(sha(await render(bilingualFixture()))).toBe('a41b7a9e52582493c037ae6a165300029ca7893966ae545a3a79116e665f893f');
  });

  it.skipIf(!dejavu)('prints it the same in DejaVu Sans too', async () => {
    expect(sha(await render(fixture(), dejavu))).toBe('42116d0701c746bb46d7c0f7a33eef73e5a526c0ab2893a913b79e6abc706474');
    expect(sha(await render(bilingualFixture(), dejavu))).toBe('bda2495d07df6704197839d911143af06309fdefd3a42a506fa7bc1b011cf8a8');
  });

  it('treats the classic style, a null style and an unknown template as no style', async () => {
    const plain = sha(await render(fixture()));
    expect(sha(await render(styled('classic')))).toBe(plain);
    expect(sha(await render({ ...fixture(), style: null }))).toBe(plain);
    expect(sha(await render({ ...fixture(), style: { template: 'neon' as PdfTemplate, font: 'sans' } }))).toBe(plain);
  });

  it('draws every template differently from the classic one', async () => {
    const hashes = new Set<string>();
    for (const template of PDF_TEMPLATES) hashes.add(sha(await render(styled(template))));
    expect(hashes.size).toBe(PDF_TEMPLATES.length);
  });

  it('keeps every text, the logo and the payment codes in every template', async () => {
    for (const base of [fixture(), bilingualFixture()]) {
      const classic = await textsOf(base);
      const classicImages = drawn.images.length;
      for (const template of PDF_TEMPLATES) {
        const texts = await textsOf(styled(template, base));
        for (const t of classic) expect(texts, `${template} lost "${t}"`).toContain(t);
        expect(drawn.images.length, template).toBe(classicImages);
      }
    }
  });

  it('puts the amount left to pay into the bold header, and the total when nothing is paid yet', async () => {
    const paid = await textsOf(styled('bold'));
    expect([...paid].filter((t) => t === '67 137,50 CZK')).toHaveLength(1);
    expect(drawn.texts.filter((t) => t === '67 137,50 CZK')).toHaveLength(2);
    await textsOf(styled('bold', bilingualFixture()));
    expect(drawn.texts.filter((t) => t === '9 000,00 EUR')).toHaveLength(2);
  });

  it.skipIf(!dejavu)('renders every template in every font family, also as a hybrid PDF/A', async () => {
    const xml = '<?xml version="1.0" encoding="UTF-8"?><rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100"/>';
    for (const family of PDF_FONT_FAMILIES) {
      const files = PDF_FONT_FAMILY_FILES[family];
      const fonts = { regular: join(dejavuDir, files.regular), bold: join(dejavuDir, files.bold) };
      for (const template of PDF_TEMPLATES) {
        const model = { ...fixture(), style: { template, font: family } };
        const pdf = await renderInvoicePdf(PDFDocument, model, fonts, { xml, profile: 'en16931', flavor: 'facturx' });
        const text = Buffer.from(pdf).toString('latin1');
        expect(text.startsWith('%PDF-'), `${template}/${family}`).toBe(true);
        expect(text, `${template}/${family}`).toContain('factur-x.xml');
      }
    }
  });

  it('keeps a Swiss QR-bill clear of the modern side band and renders it in every template', async () => {
    const bill = {
      labels: SWISS_QR_LABELS.de,
      account: 'CH44 3199 9123 0008 8901 2',
      creditor: ['Muster AG', 'Bahnhofstrasse 1', '8000 Zürich'],
      reference: null,
      message: null,
      currency: 'CHF' as const,
      amount: '100.00',
      debtor: null,
      qr: { size: 25, modules: '10'.repeat(312) + '1' },
    };
    for (const template of PDF_TEMPLATES) {
      const pdf = await renderInvoicePdf(RecordingDocument as never, { ...fixture(), style: { template, font: 'sans' }, swissQrBill: bill }, null);
      expect(pdf.byteLength, template).toBeGreaterThan(1000);
      const bands = drawn.rects.filter(([x, y, w]) => x === 0 && y === 0 && w === 16);
      if (template !== 'modern') {
        expect(bands, template).toEqual([]);
        continue;
      }
      // Full height on the first page, down to the slip's top (105 mm above the foot) on the last.
      expect(bands.map((r) => Math.round(r[3]!))).toEqual([842, Math.round(841.89 - (105 * 72) / 25.4)]);
    }
  });
});

describe('invoice PDF style values', () => {
  it('reads unknown values as the defaults', () => {
    expect(pdfTemplateOf('modern')).toBe('modern');
    expect(pdfTemplateOf('x')).toBe('classic');
    expect(pdfTemplateOf(undefined)).toBe('classic');
    expect(pdfFontFamilyOf('serif')).toBe('serif');
    expect(pdfFontFamilyOf(42)).toBe('sans');
  });

  it('stores no style for the default look, so default documents keep their old model', () => {
    expect(pdfStyleOf(undefined, undefined)).toBeNull();
    expect(pdfStyleOf('classic', 'sans')).toBeNull();
    expect(pdfStyleOf('classic', 'serif')).toEqual({ template: 'classic', font: 'serif' });
    expect(pdfStyleOf('bold', 'nope')).toEqual({ template: 'bold', font: 'sans' });
  });

  it('keeps every preset accent as it is', () => {
    for (const c of PDF_ACCENTS) {
      expect(pdfAccentFrom(c)).toBe(c);
      expect(contrastOnWhite(c)).toBeGreaterThanOrEqual(MIN_ACCENT_CONTRAST);
    }
  });

  it('darkens a custom accent that is too light to read on white, and keeps a readable one', () => {
    expect(pdfAccentFrom('#7c3aed')).toBe('#7c3aed');
    expect(pdfAccentFrom('#7C3AED')).toBe('#7c3aed');
    for (const light of ['#ffff00', '#fde68a', '#ffffff', '#22d3ee', '#a3e635']) {
      const out = pdfAccentFrom(light);
      expect(out, light).not.toBe(light);
      expect(contrastOnWhite(out), light).toBeGreaterThanOrEqual(MIN_ACCENT_CONTRAST);
      // Only just dark enough: one step lighter would fail again.
      expect(contrastOnWhite(out), light).toBeLessThan(MIN_ACCENT_CONTRAST + 1.2);
    }
    // The hue stays: yellow darkens to an olive, not to grey.
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(readableAccent('#ffff00').slice(i, i + 2), 16));
    expect(r).toBe(g);
    expect(b).toBe(0);
  });

  it('falls back to the default accent for anything that is not a colour', () => {
    for (const bad of [null, 'red', '#fff', '#12345g', 'javascript:alert(1)', 7]) expect(pdfAccentFrom(bad)).toBe(PDF_ACCENTS[0]);
  });
});
