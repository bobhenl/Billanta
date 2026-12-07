/**
 * Wire shapes and presentation helpers shared by the invoice list, the
 * invoice detail, the dashboard and the contact detail
 * (apps/backend/src/invoices/invoices.service.ts `list()` / `detail()`).
 */

import { rateSource, type HomeCurrency } from '@faktur/cz-compliance';
import type { AccessLock } from './record-lock';

export type InvoiceStatus = 'draft' | 'pending_review' | 'issued' | 'paid' | 'cancelled';
export type DocumentType = 'invoice' | 'proforma' | 'credit_note' | 'quote';
export type PaymentMethod = 'bank_transfer' | 'cash' | 'card' | 'cash_on_delivery' | 'other';
export type InvoiceSource = 'manual' | 'ai_telegram' | 'ai_whatsapp' | 'ai_voice' | 'api' | 'recurring' | 'import' | 'profile_order' | 'marketplace';

export const DOCUMENT_TYPES: DocumentType[] = ['invoice', 'proforma', 'credit_note', 'quote'];
export const INVOICE_STATUSES: InvoiceStatus[] = ['draft', 'pending_review', 'issued', 'paid', 'cancelled'];

/** The official lists of a non-CZK, non-EUR home currency, by stored mode (backend exchange-rate-mode.ts OFFICIAL_MODES). */
const OFFICIAL_MODE_SOURCES = {
  nbp_daily: 'nbp',
  mnb_daily: 'mnb',
  bnr_daily: 'bnr',
  riksbank_daily: 'riksbank',
  dnb_daily: 'nationalbanken',
  norgesbank_daily: 'norges-bank',
  hmrc_monthly: 'hmrc',
  rba_daily: 'rba',
  boc_daily: 'bank-of-canada',
  ustreasury_quarterly: 'us-treasury',
  estv_daily: 'estv'
} as const;
type OfficialMode = keyof typeof OFFICIAL_MODE_SOURCES;

export type StoredRateMode = 'cnb_daily' | 'ecb_daily' | 'ecb_cross' | OfficialMode | 'annual' | 'manual' | 'none';

export interface InvoiceRow {
  id: string;
  documentType: DocumentType;
  invoiceNumber: string | null;
  variableSymbol: string | null;
  orderNumber: string | null;
  currency: string;
  status: InvoiceStatus;
  source: InvoiceSource;
  issueDate: string | null;
  dueDate: string | null;
  taxableSupplyDate: string | null;
  /** Home currency per 1 unit of `currency` (ČNB, ECB for a euro company, the home country's official list otherwise; stored at issue); null at home. */
  exchangeRate?: string | null;
  /** How the rate was chosen at issue (Settings → Faktury → Kurz); null = issued before the setting. */
  exchangeRateMode?: StoredRateMode | null;
  /** Day of the list the rate comes from (the first day of the month for HMRC) or 1 January of the rate's year (annual), YYYY-MM-DD. */
  exchangeRateDate?: string | null;
  paidAt: string | null;
  /** Sum received so far (numeric string); equals the total once paid. */
  amountPaid?: string;
  sentAt: string | null;
  createdAt: string;
  contactId: string | null;
  contactName: string | null;
  contactIco: string | null;
  contactColor?: string | null;
  /** Null when the amounts are sealed (category "amounts"): the browser opens `encAmounts`. */
  totalWithoutVat: number | null;
  totalVat: number | null;
  total: number | null;
  /** Category "amounts": the totals envelope; the totals above are then null. */
  encAmounts?: string | null;
  /** Sealed amounts: the browser's verdict after a payment that did not cover the total. */
  sealedPaymentState?: 'partly_paid' | null;
  /** Sealed amounts: what card payment charges, stored in plain only after the user allowed card payment. */
  cardAmount?: string | null;
  isOverdue: boolean;
  /** Locked by an owner/admin; until the viewer re-authenticates the customer and notes come back empty. */
  locked?: boolean;
  lockedAt?: string | null;
  /** Who still sees it beyond the invoice area's readers; set by accessLockUserId (lib/record-lock). */
  accessLock?: AccessLock | null;
  accessLockUserId?: string | null;
  createdByUserId?: string | null;
  /** Open "customer fills in their details" link on a draft (null when none). */
  buyerDetailsToken?: string | null;
  buyerDetailsSubmittedAt?: string | null;
  /** Own "Po zdanění" split {partnerId: weight}; null = the tax model's default shares. */
  partnerShares?: Record<string, number> | null;
  /** Důvěrný režim: the note / item filter may match encrypted texts here, which only the browser can check. */
  sealedPending?: ('note' | 'item')[];
}

export interface BuyerDetailsOutcome {
  /** pending_seal: contacts are encrypted, so the answer waits for a browser with the key to make the contact. */
  mode: 'existing' | 'filled' | 'created' | 'pending_seal';
  contactId: string | null;
  pending?: {
    legalName: string;
    isPerson: boolean;
    email: string | null;
    phone: string | null;
    ico: string | null;
    dic: string | null;
    addressStreet: string | null;
    addressCity: string | null;
    addressPostalCode: string | null;
    addressCountry: string;
  };
  filled: string[];
  conflicts: { field: string; saved: string | null; submitted: string | null }[];
  autoIssue: 'issued' | 'sent' | 'skipped' | 'failed' | null;
  autoIssueError?: string | null;
}

/**
 * Which wording the CZK conversion of a foreign-currency document gets, the
 * same as its PDF (backend invoices/exchange-rate-mode.ts `rateLineLabel`):
 * `on` = ČNB rate of a given day, `ecb` = ECB rate of a given day (a euro company), `ecbCross` = an ECB
 * cross rate (a home currency whose own list was unavailable), `bank` / `bankMonth` = the home country's
 * official list of a day / of a month (HMRC), `annual` = the company's rate for a year,
 * `manual` = a typed rate, `hidden` = not printed, `legacy` = before the setting.
 */
export function fxLabelOf(row: {
  exchangeRateMode?: InvoiceRow['exchangeRateMode'];
  exchangeRateDate?: string | null;
  taxableSupplyDate?: string | null;
  issueDate?: string | null;
}):
  | { kind: 'on' | 'ecb' | 'ecbCross'; date: string }
  | { kind: 'bank'; bank: string; date: string }
  | { kind: 'bankMonth'; bank: string; date: string; month: string }
  | { kind: 'annual'; year: string }
  | { kind: 'manual' | 'hidden' | 'legacy' } {
  const fallback = row.taxableSupplyDate ?? row.issueDate ?? null;
  switch (row.exchangeRateMode) {
    case 'none':
      return { kind: 'hidden' };
    case 'manual':
      return { kind: 'manual' };
    case 'annual':
      return { kind: 'annual', year: (row.exchangeRateDate ?? fallback ?? '').slice(0, 4) };
    case 'cnb_daily': {
      const date = row.exchangeRateDate ?? fallback;
      return date ? { kind: 'on', date } : { kind: 'legacy' };
    }
    case 'ecb_daily': {
      const date = row.exchangeRateDate ?? fallback;
      return date ? { kind: 'ecb', date } : { kind: 'legacy' };
    }
    case 'ecb_cross':
      return row.exchangeRateDate ? { kind: 'ecbCross', date: row.exchangeRateDate } : { kind: 'manual' };
    default: {
      const bank = officialBankOf(row.exchangeRateMode);
      if (!bank) return { kind: 'legacy' };
      const date = row.exchangeRateDate;
      // Without the list day nothing names the bank: it would claim a rate nobody can check.
      if (!date) return { kind: 'manual' };
      if (row.exchangeRateMode === 'hmrc_monthly') return { kind: 'bankMonth', bank, date, month: `${date.slice(5, 7)}/${date.slice(0, 4)}` };
      return { kind: 'bank', bank, date };
    }
  }
}

/** Short name of the official list behind a stored mode (NBP, HMRC…), or null for ČNB, ECB and the non-list modes. */
export function officialBankOf(mode: string | null | undefined): string | null {
  const id = mode && mode in OFFICIAL_MODE_SOURCES ? OFFICIAL_MODE_SOURCES[mode as OfficialMode] : null;
  return id ? (rateSource(id)?.short ?? null) : null;
}

/** The publisher a stored rate names: the official list of its mode, else ČNB for a CZK home and the ECB otherwise. */
export function rateSourceName(mode: string | null | undefined, home: HomeCurrency): string {
  return officialBankOf(mode) ?? (home === 'CZK' && mode !== 'ecb_cross' ? 'ČNB' : 'ECB');
}

/**
 * A stored rate (home currency per 1 unit) the way its source quotes it:
 * ECB as units per euro for a euro company (25,2 CZK/EUR, not 0,0397),
 * any other home as home currency per unit (CZK/EUR, PLN/EUR).
 */
export function rateQuote(rate: number, currency: string, home: HomeCurrency): { value: number; pair: string } {
  return home === 'EUR' ? { value: 1 / rate, pair: `${currency}/EUR` } : { value: rate, pair: `${home}/${currency}` };
}

/** The draft is waiting for the customer, or the customer has filled in their details and it still is a draft. */
export function buyerDetailsState(row: { status: string; buyerDetailsToken?: string | null; buyerDetailsSubmittedAt?: string | null }): 'waiting' | 'submitted' | null {
  if (row.status !== 'draft' && row.status !== 'pending_review') return null;
  if (row.buyerDetailsSubmittedAt) return 'submitted';
  return row.buyerDetailsToken ? 'waiting' : null;
}

export interface InvoiceDetail {
  invoice: Omit<InvoiceRow, 'contactName' | 'contactIco' | 'totalWithoutVat' | 'totalVat' | 'total'> & {
    constantSymbol: string | null;
    specificSymbol: string | null;
    paymentMethod: PaymentMethod;
    paymentMethodLabel?: string | null;
    paymentInstructions?: string | null;
    noteAbove: string | null;
    noteBelow: string | null;
    internalNote: string | null;
    /** The buyer as of issue; its name and address may be envelopes (Důvěrný režim). */
    buyerSnapshot?: Partial<Record<'legalName' | 'addressStreet' | 'addressCity' | 'addressPostalCode', string | null>> | null;
    buyerContactPerson?: string | null;
    language: string;
    reverseCharge: boolean;
    exchangeRate: string | null;
    paymentFees?: string;
    receivedCzk?: string | null;
    /** POK of the sale recorded in EET 2.0 (cash, or a card in person); null without one. */
    eetPok?: string | null;
    /** Split between the tax model's partners ("Po zdanění"); null = the default shares. */
    partnerShares?: Record<string, number> | null;
    bankAccountId: string | null;
    relatedInvoiceId: string | null;
    issuedAt: string | null;
    cancelledAt: string | null;
    publicToken: string;
    /** The user's own name in front of the link key; null = the Settings prefix. */
    publicSlug?: string | null;
    reminderCount: number;
    lastReminderSentAt: string | null;
    publicViewCount: number;
    publicFirstViewedAt: string | null;
    publicLastViewedAt: string | null;
    clientResponse?: 'accepted' | 'rejected' | null;
    clientRespondedAt?: string | null;
    clientResponseName?: string | null;
    clientResponseNote?: string | null;
    buyerDetailsRequestedAt?: string | null;
    buyerDetailsEmail?: string | null;
    buyerDetailsAutoIssue?: boolean;
    buyerDetailsRequired?: ('email' | 'phone' | 'ico' | 'dic')[] | null;
    buyerDetailsOutcome?: BuyerDetailsOutcome | null;
    customFields?: { label: string; value: string; kind?: 'text' | 'amount' | 'percent'; internal?: boolean }[] | null;
    /** Category "amounts": the document's totals envelope. */
    encAmounts?: string | null;
  };
  /** The live contact (link, e-mail for sending). */
  contact: InvoiceParty | null;
  /** Customer link path segments with the readable prefix (/i/, /c/, /d/). */
  links?: { public: string; publicDefault?: string; portal: string | null; buyerDetails: string | null };
  /** The buyer as printed on the document: its issue-date snapshot when it has one. */
  buyer?: Omit<InvoiceParty, 'id'> | null;
  /** True when the issue-date snapshot differs from today's company details / contact. */
  snapshot?: { sellerDiffers: boolean; buyerDiffers: boolean };
  items: {
    id: string;
    description: string;
    quantity: string;
    unit: string | null;
    unitPrice: string;
    vatRate: string | null;
    discountPercent: string;
    lineTotalWithoutVat: number;
    /** Category "amounts": the item's real numbers; the plain ones are then the placeholder. */
    encAmounts?: string | null;
  }[];
  /** Category "amounts": `totals` and the line totals are placeholders, the browser opens the real ones. */
  amountsSealed?: boolean;
  totals: {
    totalWithoutVat: number;
    totalVat: number;
    totalWithVat: number;
    byRate: { vatRatePercent: number; totalWithoutVat: number; vatAmount: number; totalWithVat: number }[];
  };
  parent: RelatedDoc | null;
  children: RelatedDoc[];
}

export interface InvoiceParty {
  id: string;
  legalName: string;
  ico: string | null;
  dic: string | null;
  email: string | null;
  addressStreet: string | null;
  addressCity: string | null;
  addressPostalCode: string | null;
  addressCountry: string;
}

export interface RelatedDoc {
  id: string;
  documentType: DocumentType;
  invoiceNumber: string | null;
  status: InvoiceStatus;
  issueDate: string | null;
}

export const STATUS_BADGE_CLASSES: Record<InvoiceStatus | 'overdue', string> = {
  draft: 'bg-muted text-muted-foreground',
  pending_review: 'bg-warning/15 text-warning',
  issued: 'bg-accent text-accent-foreground',
  paid: 'bg-success/15 text-success',
  cancelled: 'bg-destructive/10 text-destructive line-through',
  overdue: 'bg-destructive/15 text-destructive'
};

export const TYPE_BADGE_CLASSES: Record<DocumentType, string> = {
  invoice: 'bg-primary/10 text-primary',
  proforma: 'bg-warning/15 text-warning',
  credit_note: 'bg-destructive/10 text-destructive',
  quote: 'bg-muted text-muted-foreground'
};

/** Which conversions the backend's `POST /:id/convert` accepts from each type. */
export const CONVERSIONS: Record<DocumentType, Exclude<DocumentType, 'quote'>[]> = {
  quote: ['invoice', 'proforma'],
  proforma: ['invoice'],
  invoice: ['credit_note'],
  credit_note: []
};

/** The badge to show: an issued document past its due date reads "overdue". */
export function displayStatus(row: { status: InvoiceStatus; isOverdue: boolean }): InvoiceStatus | 'overdue' {
  return row.isOverdue ? 'overdue' : row.status;
}

export function formatMoney(amount: number, currency: string, locale: string): string {
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

/** Hours and minutes in Czech time, which is where the payment's day is counted. */
export function formatTime(value: string | null | undefined, locale: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return isNaN(date.getTime()) ? null : new Intl.DateTimeFormat(locale, { timeStyle: 'short', timeZone: 'Europe/Prague' }).format(date);
}

export function formatDate(value: string | null | undefined, locale: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return isNaN(date.getTime()) ? null : new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date);
}
