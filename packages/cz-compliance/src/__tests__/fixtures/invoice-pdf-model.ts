import { BRAND_MARK_PNG_BASE64 } from '../../brand-mark.js';
import type { InvoicePdfModel } from '../../index.js';

export const PNG = `data:image/png;base64,${BRAND_MARK_PNG_BASE64}`;

/** A document that exercises every block of the layout, on two pages. */
export function fixture(): InvoicePdfModel {
  const items = Array.from({ length: 34 }, (_, i) => ({
    description: i === 3 ? 'Dlouhý popis položky, který se zalomí na více řádků: žluťoučký kůň úpěl ďábelské ódy, ľúbostné ôsmy.' : `Položka č. ${i + 1}`,
    code: i % 5 === 0 ? `KOD-${i}` : null,
    quantity: '2 ks',
    unitPrice: '1 250,00',
    discount: i % 4 === 0 ? '10 %' : '',
    vatRate: '21 %',
    total: '2 250,00',
  }));
  return {
    version: 1,
    info: { title: '2026-0042', creator: 'Billanta' },
    title: 'Faktura – daňový doklad',
    number: 'č. 2026-0042',
    accent: '#0d9488',
    tint: '#e7f5f3',
    logo: PNG,
    stamp: { text: 'UHRAZENO', color: '#059669' },
    labels: {
      supplier: 'Dodavatel',
      customer: 'Odběratel',
      description: 'Popis',
      quantity: 'Množství',
      unitPrice: 'Cena/j.',
      discount: 'Sleva',
      vat: 'DPH',
      total: 'Celkem',
      vatRecap: 'Rekapitulace DPH',
      paidSoFar: 'Uhrazeno',
      remaining: 'Zbývá uhradit',
    },
    supplier: { name: 'Šťastný & syn s.r.o.', lines: [{ text: 'Údolní 12' }, { text: '602 00 Brno' }, { text: 'IČO: 27604977' }, { text: 'DIČ: CZ27604977' }] },
    customer: { name: 'Ďurčo Ľubomír', lines: [{ text: 'Hlavná 1' }, { text: '811 01 Bratislava' }, { text: 'Kontaktní osoba: Jana Nováková', width: 240 }] },
    rows: {
      left: [
        ['Datum vystavení', '12. 12. 2026'],
        ['DUZP', '12. 12. 2026'],
        ['Datum splatnosti', '26. 12. 2026'],
      ],
      right: [
        ['Způsob úhrady', 'Převodem'],
        ['Bankovní účet', '123456789/0800'],
        ['IBAN', 'CZ65 0800 0000 1920 0014 5399'],
        ['Variabilní symbol', '20260042'],
      ],
    },
    noteAbove: 'Fakturujeme vám za {období}:',
    vars: { období: 'prosinec 2026' },
    table: { showVat: true, lumpSum: false, hasDiscount: true, items },
    totals: {
      showVat: true,
      byRate: [{ base: 'Základ 21 %', amount: '63 750,00', vat: '13 387,50' }],
      label: 'Celkem k úhradě',
      amount: '77 137,50 CZK',
      paid: { amount: '10 000,00 CZK', remaining: '67 137,50 CZK' },
      fx: ['Kurz ČNB k 12. 12. 2026: 25,125', 'DPH v CZK: 13 387,50'],
    },
    payment: {
      rows: [
        ['Bankovní účet', '123456789/0800'],
        ['Variabilní symbol', '20260042'],
      ],
      qr: { label: 'QR PLATBA', png: PNG },
      linkQr: null,
    },
    notes: {
      reverseCharge: null,
      proforma: null,
      paymentInstructions: null,
      noteBelow: 'Děkujeme za spolupráci.',
      issuedBy: 'Vystavil: Jan Novák',
    },
    credit: { text: 'Vystaveno v Billantě · billanta.cz', url: 'https://billanta.cz' },
    watermark: null,
  };
}

/** The other branches: bilingual labels, no VAT, lump sums, two codes, a watermark, no logo. */
export function bilingualFixture(): InvoicePdfModel {
  const m = fixture();
  const both = (a: string, b: string) => `${a} / ${b}`;
  return {
    ...m,
    logo: null,
    stamp: { text: 'STORNO', color: '#dc2626' },
    labels: {
      supplier: both('Dodavatel', 'Supplier'),
      customer: both('Odběratel', 'Customer'),
      description: both('Popis', 'Description'),
      quantity: both('Množství', 'Qty'),
      unitPrice: both('Cena/j.', 'Unit price'),
      discount: both('Sleva', 'Disc.'),
      vat: 'DPH',
      total: both('Celkem', 'Total'),
      vatRecap: both('Rekapitulace DPH', 'VAT summary'),
      paidSoFar: both('Uhrazeno', 'Paid'),
      remaining: both('Zbývá uhradit', 'Left to pay'),
    },
    table: { showVat: false, lumpSum: true, hasDiscount: false, items: m.table.items.slice(0, 4) },
    totals: { showVat: false, byRate: [], label: both('Celkem k úhradě', 'Total due'), amount: '9 000,00 EUR', paid: null, fx: null },
    payment: { ...m.payment, linkQr: { label: 'FAKTURA ONLINE', png: PNG } },
    notes: { ...m.notes, reverseCharge: 'Daň odvede zákazník.', proforma: 'Zálohová faktura není daňovým dokladem.' },
    watermark: { stamp: 'UKÁZKA', footer: 'Ukázkový doklad' },
  };
}
