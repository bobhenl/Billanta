/*
 * The look of an invoice PDF: a template (the layout's decoration), the
 * accent colour and the font family. Every template prints the same blocks
 * in the same order (invoice-pdf.ts), so the legal content, the payment QR
 * and the hybrid XML do not depend on the choice; only colours, rules,
 * bands and type sizes do.
 */

/** "classic" is the layout every document had before templates existed, and the default. */
export const PDF_TEMPLATES = ['classic', 'modern', 'minimal', 'elegant', 'bold', 'compact'] as const;
export type PdfTemplate = (typeof PDF_TEMPLATES)[number];

/**
 * Font families the PDF can embed. All three are DejaVu (the files of the
 * npm package `dejavu-fonts-ttf` the backend already ships), so every one
 * covers Czech and Slovak and carries the same free licence as the sans
 * the invoices always used. A Japanese or Thai document keeps its script
 * font whatever is chosen here.
 */
export const PDF_FONT_FAMILIES = ['sans', 'serif', 'mono'] as const;
export type PdfFontFamily = (typeof PDF_FONT_FAMILIES)[number];

/** The DejaVu files of each family (in `dejavu-fonts-ttf/ttf`). */
export const PDF_FONT_FAMILY_FILES: Record<PdfFontFamily, { regular: string; bold: string }> = {
  sans: { regular: 'DejaVuSans.ttf', bold: 'DejaVuSans-Bold.ttf' },
  serif: { regular: 'DejaVuSerif.ttf', bold: 'DejaVuSerif-Bold.ttf' },
  mono: { regular: 'DejaVuSansMono.ttf', bold: 'DejaVuSansMono-Bold.ttf' },
};

/** Accent colours offered for the PDF (title, total box, bands); the first is the default. */
export const PDF_ACCENTS = ['#4f46e5', '#2563eb', '#0d9488', '#16a34a', '#ea580c', '#e11d48', '#334155', '#111827'] as const;
export type PdfAccent = (typeof PDF_ACCENTS)[number];

/** What a model carries besides the accent (which it always had). */
export interface InvoicePdfStyle {
  template: PdfTemplate;
  font: PdfFontFamily;
}

export const DEFAULT_PDF_STYLE: InvoicePdfStyle = { template: 'classic', font: 'sans' };

/** A stored or posted template; unknown or missing values mean "classic". */
export function pdfTemplateOf(value: unknown): PdfTemplate {
  return PDF_TEMPLATES.find((t) => t === value) ?? 'classic';
}

/** A stored or posted font family; unknown or missing values mean "sans". */
export function pdfFontFamilyOf(value: unknown): PdfFontFamily {
  return PDF_FONT_FAMILIES.find((f) => f === value) ?? 'sans';
}

const HEX = /^#[0-9a-f]{6}$/;

/** WCAG 2 relative luminance of `#rrggbb`. */
function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}

/** WCAG 2 contrast ratio of `#rrggbb` against white paper. */
export function contrastOnWhite(hex: string): number {
  return 1.05 / (luminance(hex) + 0.05);
}

/**
 * The accent prints as bold text of 12 pt and more on white (title, total)
 * and as a fill under white bold text (bands, solid total box), so it needs
 * the WCAG 2 ratio for large text, 3:1, against white both ways.
 */
export const MIN_ACCENT_CONTRAST = 3;

/**
 * A custom colour darkened in small steps towards black until it reaches
 * `MIN_ACCENT_CONTRAST` on white; a colour that already does stays as it is.
 */
export function readableAccent(hex: string): string {
  let c = hex.toLowerCase();
  if (!HEX.test(c)) return PDF_ACCENTS[0];
  const n = parseInt(c.slice(1), 16);
  for (let k = 1; contrastOnWhite(c) < MIN_ACCENT_CONTRAST && k <= 20; k++) {
    const f = 1 - k * 0.05;
    const ch = (shift: number) => Math.round(((n >> shift) & 255) * f);
    c = `#${((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1)}`;
  }
  return c;
}

/** Whether `value` is a colour the accent setting accepts: a preset or any `#rrggbb`. */
export function isPdfAccent(value: unknown): value is string {
  return typeof value === 'string' && HEX.test(value.toLowerCase());
}

/**
 * The accent to print: a preset as it is, a custom `#rrggbb` made readable,
 * anything else the default.
 */
export function pdfAccentFrom(value: unknown): string {
  const preset = PDF_ACCENTS.find((c) => c === value);
  if (preset) return preset;
  return isPdfAccent(value) ? readableAccent(value) : PDF_ACCENTS[0];
}

/** A pale tint of `hex` (mixed with white) for the total box background. */
export function pdfTintOf(hex: string, amount = 0.1): string {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c: number) => Math.round(255 - (255 - c) * amount);
  const [r, g, b] = [mix((n >> 16) & 255), mix((n >> 8) & 255), mix(n & 255)];
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/** The style a model should carry: null for the default, so old and default documents stay identical. */
export function pdfStyleOf(template: unknown, font: unknown): InvoicePdfStyle | null {
  const style = { template: pdfTemplateOf(template), font: pdfFontFamilyOf(font) };
  return style.template === 'classic' && style.font === 'sans' ? null : style;
}
