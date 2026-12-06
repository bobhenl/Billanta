'use server';

import { revalidatePath } from 'next/cache';
import type { TaxDeadlineKind, TaxDeadlineMarks } from '@faktur/cz-compliance';
import { apiFetch } from '@/lib/api-client';
import { backendMessage } from '@/lib/action-error';

type Result = { ok: true } | { ok: false; error: string };

/** The company's done marks and muted kinds; null when the backend can't say (older backend, no access). */
export async function fetchTaxDeadlineMarks(): Promise<TaxDeadlineMarks | null> {
  try {
    return await apiFetch<TaxDeadlineMarks>('/api/v1/tax-deadlines/marks');
  } catch {
    return null;
  }
}

async function put(path: string, body: unknown): Promise<Result> {
  try {
    await apiFetch(path, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    revalidatePath('/[locale]/(dashboard)/dashboard', 'page');
    return { ok: true };
  } catch (error) {
    return { ok: false, error: backendMessage(error) };
  }
}

/** Marks one occurrence (kind + due day, YYYY-MM-DD) as paid or filed, or takes the mark back. */
export async function setTaxDeadlineDone(kind: TaxDeadlineKind, date: string, done: boolean): Promise<Result> {
  return put('/api/v1/tax-deadlines/done', { kind, date, done });
}

/** Turns reminders of a kind off for the whole company, or back on. */
export async function setTaxDeadlineMuted(kind: TaxDeadlineKind, muted: boolean): Promise<Result> {
  return put('/api/v1/tax-deadlines/muted', { kind, muted });
}
