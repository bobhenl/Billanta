'use server';

import { revalidatePath } from 'next/cache';
import { apiFetch } from '@/lib/api-client';
import { backendMessage } from '@/lib/action-error';
import type { AccountingStatus, LedgerAccount, SyncSummary } from '@/lib/accounting';
import type { SettingsResult } from '../../settings/actions';

async function call<T>(path: string, method: 'POST' | 'PATCH', body?: unknown): Promise<SettingsResult<T>> {
  try {
    const data = await apiFetch<T>(path, {
      method,
      ...(body !== undefined ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {})
    });
    revalidatePath('/[locale]/(dashboard)/reports', 'layout');
    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: backendMessage(error) };
  }
}

/** Owner/admin only (the backend keeps `v1/accounting/settings` to them). */
export async function enableAccounting() {
  return call<AccountingStatus>('/api/v1/accounting/settings/enable', 'POST');
}

export async function disableAccounting() {
  return call<AccountingStatus>('/api/v1/accounting/settings/disable', 'POST');
}

export async function lockAccountingPeriod(lockedThrough: string) {
  return call<AccountingStatus>('/api/v1/accounting/settings/lock', 'POST', { lockedThrough });
}

/** Posts new and changed documents; safe to repeat. */
export async function syncLedger() {
  return call<SyncSummary>('/api/v1/accounting/sync', 'POST');
}

export async function addLedgerAccount(code: string, name: string) {
  return call<LedgerAccount>('/api/v1/accounting/accounts', 'POST', { code, name });
}

export async function setLedgerAccountActive(id: string, active: boolean) {
  return call<LedgerAccount>(`/api/v1/accounting/accounts/${encodeURIComponent(id)}`, 'PATCH', { active });
}
