'use server';

import { revalidatePath } from 'next/cache';
import { apiFetch } from '@/lib/api-client';
import { backendMessage } from '@/lib/action-error';
import type { RecurringFrequency, RecurringMode, RecurringSchedule } from './types';

type Result<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

async function call<T>(path: string, init: RequestInit): Promise<Result<T>> {
  try {
    const data = await apiFetch<T>(path, init);
    revalidatePath('/[locale]/(dashboard)/invoices', 'layout');
    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: backendMessage(error) };
  }
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
});

/** What the form saves; dates are `YYYY-MM-DD`. Without `lineItems` the stored items stay (encrypted ones the form can't show). */
export interface RecurringInput {
  contactId: string;
  frequency: RecurringFrequency;
  intervalCount: number;
  startDate: string;
  endDate: string | null;
  maxRuns: number | null;
  dueInDays: number | null;
  mode: RecurringMode;
  currency: string;
  lineItems?: { description: string; quantity: number; unit: string | null; unitPrice: number; vatRate: number | null; discountPercent: number }[];
}

export async function createRecurring(input: RecurringInput) {
  return call<RecurringSchedule>('/api/v1/recurring-invoices', json('POST', input));
}

export async function updateRecurring(id: string, input: RecurringInput) {
  return call<RecurringSchedule>(`/api/v1/recurring-invoices/${id}`, json('PATCH', input));
}

export async function pauseRecurring(id: string) {
  return call<RecurringSchedule>(`/api/v1/recurring-invoices/${id}/pause`, { method: 'POST' });
}

export async function resumeRecurring(id: string) {
  return call<RecurringSchedule>(`/api/v1/recurring-invoices/${id}/resume`, { method: 'POST' });
}

export async function deleteRecurring(id: string) {
  return call<unknown>(`/api/v1/recurring-invoices/${id}`, { method: 'DELETE' });
}
