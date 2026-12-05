'use server';

import { revalidatePath } from 'next/cache';
import { apiFetch } from '@/lib/api-client';
import { backendMessage } from '@/lib/action-error';

export type PayoutActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

/** Records a self-billed payout draft under the platform's own invoice number (never Billanta's numbering). */
export async function recordSelfBilled(invoiceId: string, number: string): Promise<PayoutActionResult> {
  try {
    await apiFetch(`/api/v1/payout-imports/self-billed/${encodeURIComponent(invoiceId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ number })
    });
    revalidatePath('/[locale]/(dashboard)/settings/payout-imports', 'page');
    revalidatePath('/[locale]/(dashboard)/invoices', 'layout');
    return { ok: true, data: undefined };
  } catch (error) {
    return { ok: false, error: await backendMessage(error) };
  }
}
