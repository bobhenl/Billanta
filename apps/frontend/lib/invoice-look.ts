import {
  isPdfAccent,
  PDF_ACCENTS,
  PDF_FONT_FAMILIES,
  PDF_TEMPLATES,
  pdfAccentFrom,
  pdfFontFamilyOf,
  pdfTemplateOf,
  type PdfFontFamily,
  type PdfTemplate
} from '@faktur/cz-compliance';

/**
 * The invoice look a person picks: one of the preset layouts, a font family
 * and an accent colour (a preset or their own). The layouts themselves live
 * in cz-compliance (invoice-pdf.ts), so the server and the browser draw the
 * same PDF; this is the form side of it.
 */
export type InvoiceLook = { template: PdfTemplate; font: PdfFontFamily; accent: string };

export const DEFAULT_LOOK: InvoiceLook = { template: 'classic', font: 'sans', accent: PDF_ACCENTS[0] };
export { PDF_ACCENTS, PDF_FONT_FAMILIES, PDF_TEMPLATES };

/** A look read back from storage (draft, kept invoice); anything unknown falls back to the default. */
export function lookFrom(value: unknown): InvoiceLook {
  const v = (value && typeof value === 'object' ? value : {}) as { template?: unknown; font?: unknown; accent?: unknown };
  return {
    template: pdfTemplateOf(v.template),
    font: pdfFontFamilyOf(v.font),
    accent: isPdfAccent(v.accent) ? v.accent.toLowerCase() : DEFAULT_LOOK.accent
  };
}

export function isDefaultLook(look: InvoiceLook): boolean {
  return look.template === DEFAULT_LOOK.template && look.font === DEFAULT_LOOK.font && look.accent === DEFAULT_LOOK.accent;
}

/**
 * The `style` of the guest PDF body. The default look sends none, so a body
 * (and a kept invoice) without a choice stays exactly what it was before.
 */
export function guestStyleOf(look: InvoiceLook): InvoiceLook | undefined {
  return isDefaultLook(look) ? undefined : look;
}

/** What the hex field holds as a colour: `#1a2b3c`, `1a2b3c` or `#abc` → `#rrggbb`, else null. */
export function parseHexInput(text: string): string | null {
  const t = text.trim().replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{6}$/.test(t)) return `#${t}`;
  if (/^[0-9a-f]{3}$/.test(t)) return `#${[...t].map((c) => c + c).join('')}`;
  return null;
}

/**
 * The colour the PDF will actually print for `accent`: a preset as is, a
 * custom one darkened until white text on it and it on white paper stay
 * readable (3:1, cz-compliance `readableAccent`). `adjusted` tells the
 * picker to say so next to the swatch.
 */
export function printedAccent(accent: string): { color: string; adjusted: boolean } {
  const color = pdfAccentFrom(accent);
  return { color, adjusted: color !== accent.toLowerCase() };
}
