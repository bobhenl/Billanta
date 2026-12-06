import type { DocumentType } from '../new/types';

/**
 * Built-in starter templates for the gallery. Texts (name, description, item
 * descriptions) live in `templates.presets.<key>` so they follow the UI
 * language; numbers are just sensible starting values to overwrite. A unit
 * is a key of `templates.presets.units`, and `'standard'` is the standard
 * VAT rate of the company's own country (21 % in CZ, 23 % in SK, 19 % in DE).
 */
export interface TemplatePreset {
  key: string;
  icon: 'clock' | 'repeat' | 'package' | 'wallet' | 'file' | 'home';
  documentType: DocumentType;
  dueInDays: number;
  items: { quantity: number; unit: 'hour' | 'month' | 'piece' | ''; unitPrice: number; vatRate: 'standard' | 0 }[];
}

export const TEMPLATE_PRESETS: TemplatePreset[] = [
  { key: 'hourly', icon: 'clock', documentType: 'invoice', dueInDays: 14, items: [{ quantity: 10, unit: 'hour', unitPrice: 1200, vatRate: 'standard' }] },
  { key: 'retainer', icon: 'repeat', documentType: 'invoice', dueInDays: 14, items: [{ quantity: 1, unit: 'month', unitPrice: 15000, vatRate: 'standard' }] },
  {
    key: 'goods',
    icon: 'package',
    documentType: 'invoice',
    dueInDays: 14,
    items: [
      { quantity: 1, unit: 'piece', unitPrice: 0, vatRate: 'standard' },
      { quantity: 1, unit: 'piece', unitPrice: 150, vatRate: 'standard' }
    ]
  },
  { key: 'advance', icon: 'wallet', documentType: 'proforma', dueInDays: 7, items: [{ quantity: 1, unit: '', unitPrice: 10000, vatRate: 'standard' }] },
  {
    key: 'quote',
    icon: 'file',
    documentType: 'quote',
    dueInDays: 30,
    items: [
      { quantity: 8, unit: 'hour', unitPrice: 1200, vatRate: 'standard' },
      { quantity: 16, unit: 'hour', unitPrice: 1200, vatRate: 'standard' },
      { quantity: 40, unit: 'hour', unitPrice: 1200, vatRate: 'standard' }
    ]
  },
  {
    key: 'rent',
    icon: 'home',
    documentType: 'invoice',
    dueInDays: 10,
    items: [
      { quantity: 1, unit: 'month', unitPrice: 12000, vatRate: 0 },
      { quantity: 1, unit: 'month', unitPrice: 2500, vatRate: 0 }
    ]
  }
];
