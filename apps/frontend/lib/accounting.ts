/** Podvojné účetnictví (preview): what `v1/accounting` returns, and the error codes the page translates. */

export type AccountingView = 'journal' | 'ledger' | 'trial' | 'accounts';
export const ACCOUNTING_VIEWS: readonly AccountingView[] = ['journal', 'ledger', 'trial', 'accounts'];

export type AccountKind = 'A' | 'P' | 'N' | 'V' | 'Z' | 'U';

export interface AccountingStatus {
  available: boolean;
  enabled: boolean;
  enabledAt: string | null;
  lockedThrough: string | null;
}

export interface LedgerAccount {
  id: string;
  code: string;
  synthetic: string;
  name: string;
  kind: AccountKind;
  isSystem: boolean;
  active: boolean;
}

export interface JournalLine {
  account: string;
  accountName: string;
  side: 'D' | 'C';
  amount: number;
  currency: string | null;
  foreignAmount: number | null;
  rate: number | null;
}

export interface JournalEntry {
  id: string;
  number: number;
  entryDate: string;
  description: string;
  documentRef: string | null;
  sourceType: string;
  reversesEntryId: string | null;
  reversedByEntryId: string | null;
  lines: JournalLine[];
}

export interface JournalPage {
  page: number;
  pageSize: number;
  total: number;
  entries: JournalEntry[];
}

export interface TrialBalanceRow {
  code: string;
  name: string;
  kind: AccountKind;
  level: 'synthetic' | 'analytic';
  opening: number;
  debit: number;
  credit: number;
  closing: number;
}

export interface TrialBalance {
  from: string;
  to: string;
  rows: TrialBalanceRow[];
  totals: { opening: number; debit: number; credit: number; closing: number };
  balanced: boolean;
}

export interface AccountLedger {
  account: { code: string; name: string; kind: AccountKind };
  opening: number;
  debit: number;
  credit: number;
  closing: number;
  rows: { entryDate: string; number: number; description: string; documentRef: string | null; account: string; debit: number; credit: number; balance: number }[];
}

export type SkipReason = 'amounts_sealed' | 'rate_unavailable' | 'needs_review' | 'currency_mismatch' | 'unsupported_document' | 'missing_date';

export interface SyncSummary {
  posted: number;
  reversed: number;
  unchanged: number;
  skipped: { sourceType: string; sourceId: string; documentRef: string | null; reason: SkipReason }[];
}

/** Codes the backend sends that have their own text under `accounting.errors`; anything else shows `generic`. */
export const ACCOUNTING_ERRORS = [
  'accounting_disabled',
  'accounting_unavailable',
  'period_lock_backwards',
  'period_lock_future',
  'period_locked',
  'invalid_account',
  'invalid_date',
  'invalid_range',
  'unknown_synthetic_account',
  'account_code_taken',
  'account_not_found'
] as const;
export type AccountingError = (typeof ACCOUNTING_ERRORS)[number] | 'generic';
export const accountingError = (code: string): AccountingError => ((ACCOUNTING_ERRORS as readonly string[]).includes(code) ? (code as AccountingError) : 'generic');

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** `?from=&to=` from the URL, or 1 January of this year to today. */
export function accountingRange(from: string | undefined, to: string | undefined, today = new Date()): { from: string; to: string } {
  const end = to && DAY.test(to) ? to : today.toISOString().slice(0, 10);
  const start = from && DAY.test(from) && from <= end ? from : `${end.slice(0, 4)}-01-01`;
  return { from: start, to: end };
}
