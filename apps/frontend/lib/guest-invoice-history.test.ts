// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { guestInvoiceTotal, guestPdfBody, guestPdfFileName, newestFirst, templateDraft, withoutGuestInvoice } from './guest-invoice-history';
import type { GuestInvoiceBody } from './guest-invoices';

const invoice = (invoiceNumber: string, extra: Partial<GuestInvoiceBody> = {}): GuestInvoiceBody => ({
  invoiceNumber,
  issueDate: '2026-11-02',
  dueDate: '2026-11-23',
  documentType: 'invoice',
  country: 'CZ',
  language: 'cs',
  currency: 'EUR',
  paymentMethod: 'bank_transfer',
  vatPayer: true,
  supplier: { name: 'Jana Nováková', ico: '12345678', street: 'Dlouhá 1', city: 'Brno', iban: 'CZ6508000000192000145399' },
  customer: { name: 'Acme s.r.o.', ico: '87654321' } as GuestInvoiceBody['customer'],
  note: 'Díky',
  items: [
    { description: 'Web', quantity: 2, unit: 'hod', unitPrice: 100, vatRate: 21 },
    { description: 'Hosting', quantity: 1, unit: '', unitPrice: 50, vatRate: 12 }
  ],
  keptAt: '2026-11-02T10:00:00.000Z',
  ...extra
});

const options = { today: '2026-12-12', now: 1, savedProfile: null, defaultVatRate: '21' };

describe('templateDraft', () => {
  it('continues the numbering after the last kept invoice, not after the one used as template', () => {
    const history = [invoice('2026-0007'), invoice('2026-0009'), invoice('2026-0008')];
    assert.equal(templateDraft(history[0]!, { ...options, history }).invoiceNumber, '2026-0009');
  });

  it("starts at the year's first number when the last one has no digits", () => {
    const history = [invoice('ABC')];
    assert.equal(templateDraft(history[0]!, { ...options, history }).invoiceNumber, '20260001');
  });

  it("dates the new invoice today, keeping the old payment term, and marks the draft as today's", () => {
    const d = templateDraft(invoice('1'), { ...options, history: [invoice('1')] });
    assert.equal(d.issueDate, '2026-12-12');
    assert.equal(d.taxableSupplyDate, '2026-12-12');
    assert.equal(d.dueDate, '2027-01-02');
    // The form takes the number and dates only from a draft saved today.
    assert.equal(d.day, '2026-12-12');
  });

  it('leaves the due date empty when the original had none', () => {
    assert.equal(templateDraft(invoice('1', { dueDate: undefined }), { ...options, history: [] }).dueDate, '');
  });

  it('copies supplier, customer, items, currency and note', () => {
    const d = templateDraft(invoice('1'), { ...options, history: [] });
    assert.equal(d.supplier.name, 'Jana Nováková');
    assert.equal(d.supplier.iban, 'CZ6508000000192000145399');
    assert.equal(d.supplier.email, '');
    assert.equal(d.customer.name, 'Acme s.r.o.');
    assert.equal(d.customer.ico, '87654321');
    assert.equal(d.currency, 'EUR');
    assert.equal(d.note, 'Díky');
    assert.deepEqual(d.items[0], { description: 'Web', quantity: '2', unit: 'hod', unitPrice: '100', vatRate: '21' });
    assert.equal(d.items[1]!.vatRate, '12');
    assert.equal(d.profile?.useCase, 'vat');
  });

  it("gives a non-VAT invoice's items the country's standard rate instead of the 0 they went out with", () => {
    const d = templateDraft(invoice('1', { vatPayer: false }), { ...options, history: [], defaultVatRate: '23' });
    assert.deepEqual(
      d.items.map((i) => i.vatRate),
      ['23', '23']
    );
    assert.equal(d.vatPayer, false);
  });

  it('turns a PayPal "other" method back into its own button', () => {
    const d = templateDraft(invoice('1', { paymentMethod: 'other', paymentMethodLabel: 'PayPal', paymentInstructions: 'me@pp' }), { ...options, history: [] });
    assert.equal(d.paymentMethod, 'paypal');
    assert.equal(d.paymentLabel, '');
    assert.equal(d.paymentInstructions, 'me@pp');
  });

  it('reads an entry with missing fields without throwing', () => {
    const d = templateDraft({ invoiceNumber: '5', issueDate: '2026-10-01' } as GuestInvoiceBody, { ...options, history: [] });
    assert.equal(d.customer.name, '');
    assert.equal(d.items.length, 1);
    assert.equal(d.documentType, 'invoice');
  });
});

describe('the list', () => {
  it('shows the last kept invoice first', () => {
    assert.deepEqual(
      newestFirst([invoice('1'), invoice('3'), invoice('2')]).map((i) => i.invoiceNumber),
      ['2', '3', '1']
    );
  });

  it('deletes only the chosen invoice', () => {
    assert.deepEqual(
      withoutGuestInvoice([invoice('1'), invoice('2'), invoice('3')], '2').map((i) => i.invoiceNumber),
      ['1', '3']
    );
  });

  it('totals with VAT for a VAT payer, without it under reverse charge or for a non-payer', () => {
    assert.equal(guestInvoiceTotal(invoice('1')), 298);
    assert.equal(guestInvoiceTotal(invoice('1', { reverseCharge: true })), 250);
    assert.equal(guestInvoiceTotal(invoice('1', { vatPayer: false })), 250);
  });

  it('keeps the invoice look for a re-download and for the next invoice made from it', () => {
    const style = { template: 'elegant', font: 'serif', accent: '#7c3aed' };
    assert.deepEqual(guestPdfBody(invoice('1', { style })).style, style);
    assert.deepEqual(templateDraft(invoice('1', { style }), { ...options, history: [] }).look, style);
    assert.deepEqual(templateDraft(invoice('1'), { ...options, history: [] }).look, { template: 'classic', font: 'sans', accent: '#4f46e5' });
  });

  it('posts the kept body again without its bookkeeping and names the file like the form', () => {
    const body = guestPdfBody(invoice('FV 2026/1'));
    assert.equal('keptAt' in body, false);
    assert.equal(body.invoiceNumber, 'FV 2026/1');
    assert.equal(guestPdfFileName(invoice('FV 2026/1', { documentType: 'credit_note' })), 'dobropis-FV_2026_1.pdf');
  });
});
