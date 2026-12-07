import type { InvoiceStatus } from '@/lib/invoice-ui';

export type RecurringFrequency = 'weekly' | 'monthly' | 'quarterly' | 'yearly';
export type RecurringMode = 'draft' | 'auto';
export type ScheduleStatus = 'active' | 'paused' | 'ended';

export interface RecurringItem {
  description: string;
  quantity: number | string;
  unit?: string | null;
  unitPrice: number | string;
  vatRate: number | string | null;
  discountPercent?: number | string | null;
  encAmounts?: string | null;
}

/** `GET /api/v1/recurring-invoices(/:id)`: the template plus what the list shows. */
export interface RecurringSchedule {
  id: string;
  contactId: string;
  contactName: string | null;
  contactHasEmail: boolean;
  frequency: RecurringFrequency;
  intervalCount: number;
  startDate: string;
  nextRunDate: string;
  endDate: string | null;
  maxRuns: number | null;
  runsCount: number;
  dueInDays: number | null;
  mode: RecurringMode;
  currency: string;
  lineItemsSnapshot: RecurringItem[];
  encAmounts: string | null;
  isActive: boolean;
  status: ScheduleStatus;
  /** With VAT; null when the amounts are encrypted. */
  total: string | number | null;
  lastRunAt: string | null;
  lastOutcome: { invoiceId: string | null; runDate: string; result: 'draft' | 'issued' | 'sent' | 'skipped'; reason?: string | null } | null;
}

/** `GET /api/v1/recurring-invoices/:id/invoices`. */
export interface RecurringRun {
  id: string;
  invoiceNumber: string | null;
  status: InvoiceStatus;
  runDate: string | null;
  issueDate: string | null;
  dueDate: string | null;
  sentAt: string | null;
  needsAttention: boolean;
  currency: string;
}

/** The interval choices of the form; "everyN" is monthly with a count above one. */
export type IntervalKind = 'monthly' | 'quarterly' | 'yearly' | 'everyN' | 'weekly';

export function intervalKindOf(frequency: RecurringFrequency, count: number): IntervalKind {
  if (frequency === 'monthly' && count > 1) return 'everyN';
  return frequency;
}

/** A stored date (midnight UTC of the run day) as `YYYY-MM-DD`. */
export const dayOf = (iso: string | null | undefined): string => (iso ? iso.slice(0, 10) : '');
