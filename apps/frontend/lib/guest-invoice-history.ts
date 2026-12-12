import { GUEST_HISTORY_KEY, nextGuestNumber, readGuestInvoices, type GuestInvoiceBody } from './guest-invoices';
import { lookFrom, type InvoiceLook } from './invoice-look';

/**
 * The "my invoices in this browser" page on /create-invoice/my-invoices: a
 * view over the same history `lib/guest-invoices.ts` keeps for the account
 * import, never a second store. Each entry is the exact body its PDF was made
 * from, so a re-download posts it again unchanged and "use as template" turns
 * it back into the form's draft.
 */

/** The form's draft (`DRAFT_KEY` in guest-invoice-form.tsx); the form restores it on load. */
export const GUEST_DRAFT_KEY = 'billanta.guestInvoice.draft';
/** The form's "what is it for" answer (`PROFILE_KEY` there). */
export const GUEST_PROFILE_KEY = 'billanta.guestInvoice.profile';

type Party = { name: string; street: string; city: string; postalCode: string; ico: string; dic: string };
type Supplier = Party & {
  email: string;
  phone: string;
  bankAccountNumber: string;
  bankCode: string;
  iban: string;
  swift: string;
  localAccount: string;
  taxIds: Record<string, string>;
};
type Item = { description: string; quantity: string; unit: string; unitPrice: string; vatRate: string };
export type GuestProfile = { useCase: 'freelancer' | 'vat' | 'regular' | 'foreign' | 'oneoff'; billing: 'hours' | 'goods' | 'project' };
type DocumentType = 'invoice' | 'proforma' | 'credit_note';

/** Mirrors the form's `Draft` type: the form reads exactly this shape back. */
export type GuestFormDraft = {
  savedAt: number;
  day: string;
  profile: GuestProfile | null;
  sellerCountry: string;
  currency: string;
  language: string;
  vatPayer: boolean;
  documentType: DocumentType;
  reverseCharge: boolean;
  relatedInvoiceNumber: string;
  paymentMethod: string;
  paymentLabel: string;
  paymentInstructions: string;
  supplier: Supplier;
  customer: Party;
  items: Item[];
  note: string;
  invoiceNumber: string;
  issueDate: string;
  taxableSupplyDate: string;
  dueDate: string;
  /** The invoice look; older drafts have none and get the default. */
  look?: InvoiceLook;
};

type StoredItem = { description?: unknown; quantity?: unknown; unit?: unknown; unitPrice?: unknown; vatRate?: unknown };

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const numberOf = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);
const itemsOf = (body: GuestInvoiceBody): StoredItem[] => (Array.isArray(body.items) ? (body.items as StoredItem[]).filter((i) => i && typeof i === 'object') : []);
const DOCUMENT_TYPES: readonly string[] = ['invoice', 'proforma', 'credit_note'];
const documentTypeOf = (body: GuestInvoiceBody): DocumentType => (DOCUMENT_TYPES.includes(body.documentType) ? (body.documentType as DocumentType) : 'invoice');

/** The order they were kept in, last first: a re-download from the list does not reorder it. */
export function newestFirst(list: GuestInvoiceBody[]): GuestInvoiceBody[] {
  return [...list].reverse();
}

/** The total the form showed: VAT on top only for a VAT payer without reverse charge. */
export function guestInvoiceTotal(body: GuestInvoiceBody): number {
  const vat = body.vatPayer === true && body.reverseCharge !== true;
  const total = itemsOf(body).reduce((sum, i) => {
    const base = numberOf(i.quantity) * numberOf(i.unitPrice);
    return sum + base * (1 + (vat ? numberOf(i.vatRate) : 0) / 100);
  }, 0);
  return Math.round(total * 100) / 100;
}

/** The body posted to the PDF endpoint again: what was posted the first time, minus this browser's bookkeeping. */
export function guestPdfBody(body: GuestInvoiceBody): Omit<GuestInvoiceBody, 'keptAt'> {
  const { keptAt: _kept, ...rest } = body;
  return rest;
}

const FILE_PREFIX: Record<DocumentType, string> = { invoice: 'faktura', proforma: 'zalohova-faktura', credit_note: 'dobropis' };

/** The same file name the form gives a fresh download. */
export function guestPdfFileName(body: GuestInvoiceBody): string {
  return `${FILE_PREFIX[documentTypeOf(body)]}-${body.invoiceNumber.trim().replace(/[^\w.-]+/g, '_')}.pdf`;
}

export function withoutGuestInvoice(list: GuestInvoiceBody[], invoiceNumber: string): GuestInvoiceBody[] {
  return list.filter((i) => i.invoiceNumber !== invoiceNumber);
}

/** Forgets one invoice (they are keyed by number, see `rememberGuestInvoice`). */
export function forgetGuestInvoice(invoiceNumber: string): GuestInvoiceBody[] {
  const list = withoutGuestInvoice(readGuestInvoices(), invoiceNumber);
  try {
    if (list.length) localStorage.setItem(GUEST_HISTORY_KEY, JSON.stringify(list));
    else localStorage.removeItem(GUEST_HISTORY_KEY);
  } catch {
    // Blocked storage: nothing was kept either.
  }
  return list;
}

/** PayPal, Revolut and a set-off went out as "other" with their name; the form has its own buttons for them. */
const NAMED_METHODS: Record<string, string> = { PayPal: 'paypal', Revolut: 'revolut', 'Zápočtem': 'offset', 'Zápočtom': 'offset', 'Set-off': 'offset' };

const dayMs = 86_400_000;
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayOf = (iso: string) => Date.parse(`${iso}T12:00:00`);
const addDays = (iso: string, days: number) => isoDay(new Date(dayOf(iso) + days * dayMs));

/**
 * A kept invoice turned back into the form's draft for the next one: the
 * same supplier, customer, items, currency and payment details, but the next
 * number after the last kept invoice and today's dates (the due date keeps
 * its distance from the issue date). `day` is today, so the form takes the
 * number and dates as they are instead of resetting them.
 */
export function templateDraft(
  body: GuestInvoiceBody,
  {
    history,
    today,
    now,
    savedProfile,
    defaultVatRate
  }: {
    /** In kept order; the number continues after the last one, as on the form. */
    history: GuestInvoiceBody[];
    /** The visitor's local day, `YYYY-MM-DD`. */
    today: string;
    now: number;
    savedProfile: GuestProfile | null;
    /** The standard rate of the supplier's country, for items of a non-VAT invoice (they went out at 0). */
    defaultVatRate: string;
  }
): GuestFormDraft {
  const last = history.at(-1)?.invoiceNumber;
  const vatPayer = body.vatPayer === true;
  const s = (body.supplier ?? {}) as Record<string, unknown>;
  const c = (body.customer ?? {}) as Record<string, unknown>;
  const issue = str(body.issueDate);
  const due = str(body.dueDate);
  const term = issue && due ? Math.round((dayOf(due) - dayOf(issue)) / dayMs) : NaN;
  const storedMethod = str(body.paymentMethod) || 'bank_transfer';
  const label = str(body.paymentMethodLabel);
  const named = storedMethod === 'other' ? NAMED_METHODS[label] : undefined;
  const items = itemsOf(body).map((i) => ({
    description: str(i.description),
    quantity: String(numberOf(i.quantity) || 1),
    unit: str(i.unit),
    unitPrice: String(numberOf(i.unitPrice)),
    vatRate: vatPayer ? String(numberOf(i.vatRate)) : defaultVatRate
  }));
  const units = new Set(items.map((i) => i.unit));
  const billing = savedProfile?.billing ?? (units.has('hod') ? 'hours' : units.has('ks') ? 'goods' : 'project');
  // The VAT answer follows the invoice, not whatever was picked last.
  const useCase = vatPayer ? 'vat' : savedProfile && savedProfile.useCase !== 'vat' ? savedProfile.useCase : 'freelancer';
  const taxIds = s.taxIds && typeof s.taxIds === 'object' ? (s.taxIds as Record<string, string>) : {};
  return {
    savedAt: now,
    day: today,
    profile: { useCase, billing },
    sellerCountry: str(body.country) || 'CZ',
    currency: str(body.currency) || 'CZK',
    language: str(body.language) || 'cs',
    vatPayer,
    documentType: documentTypeOf(body),
    reverseCharge: vatPayer && body.reverseCharge === true,
    relatedInvoiceNumber: str(body.relatedInvoiceNumber),
    paymentMethod: named ?? storedMethod,
    paymentLabel: named ? '' : label,
    paymentInstructions: str(body.paymentInstructions),
    supplier: {
      name: str(s.name),
      street: str(s.street),
      city: str(s.city),
      postalCode: str(s.postalCode),
      ico: str(s.ico),
      dic: str(s.dic),
      email: str(s.email),
      phone: str(s.phone),
      bankAccountNumber: str(s.bankAccountNumber),
      bankCode: str(s.bankCode),
      iban: str(s.iban),
      swift: str(s.swift),
      localAccount: str(s.localAccount),
      taxIds
    },
    customer: { name: str(c.name), street: str(c.street), city: str(c.city), postalCode: str(c.postalCode), ico: str(c.ico), dic: str(c.dic) },
    items: items.length ? items : [{ description: '', quantity: '1', unit: '', unitPrice: '', vatRate: defaultVatRate }],
    note: str(body.note),
    invoiceNumber: (last && nextGuestNumber(last)) || `${today.slice(0, 4)}0001`,
    issueDate: today,
    taxableSupplyDate: today,
    dueDate: Number.isFinite(term) ? addDays(today, Math.max(0, Math.min(365, term))) : '',
    // The next invoice looks like the one it was made from.
    look: lookFrom(body.style)
  };
}

/** Whether the form holds an unfinished invoice that a template would replace. */
export function hasUnfinishedDraft(): boolean {
  try {
    const d = JSON.parse(localStorage.getItem(GUEST_DRAFT_KEY) ?? 'null') as Partial<GuestFormDraft> | null;
    return Boolean(d && (d.customer?.name?.trim() || d.items?.some((i) => i.description?.trim() || i.unitPrice?.trim())));
  } catch {
    return false;
  }
}

export function readGuestProfile(): GuestProfile | null {
  try {
    const p = JSON.parse(localStorage.getItem(GUEST_PROFILE_KEY) ?? 'null') as GuestProfile | null;
    return p?.useCase && p.billing ? p : null;
  } catch {
    return null;
  }
}

export function writeGuestDraft(draft: GuestFormDraft) {
  try {
    localStorage.setItem(GUEST_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Blocked storage: the form opens empty then.
  }
}
