'use server';

import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { apiFetch, ApiError } from '@/lib/api-client';
import { auth } from '@/auth';
import { grantUnlock, revokeUnlock } from '@/lib/invoice-unlock';
import { allow } from '@/lib/rate-limit';
import { stepUpKind, verifyPassword } from '@/lib/reauth';
import { documentsOutText } from '@/lib/plan-refusal';
import { issueRefusalText } from '@/lib/issue-refusal';

/**
 * Server actions behind the invoice detail page and the list's row menu.
 * Each returns a small result object instead of throwing, so the client can
 * show a toast with the backend's reason.
 */

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

async function run<T>(path: string, init: RequestInit = { method: 'POST' }): Promise<ActionResult<T>> {
  try {
    const data = await apiFetch<T>(path, init);
    revalidatePath('/[locale]/(dashboard)/invoices', 'layout');
    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: await backendMessage(error) };
  }
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
});

/** Owner/admin only (the backend checks); unlocking needs a fresh unlock first. */
export async function setInvoiceLock(id: string, locked: boolean) {
  return run<{ id: string; locked: boolean }>(`/api/v1/invoices/${id}/lock`, json('PATCH', { locked }));
}

/** Re-auth that opens locked invoices for a few minutes in this browser. */
export async function unlockInvoices(password: string): Promise<ActionResult> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId || session.twoFactor === 'pending') return { ok: false, error: 'not_signed_in' };
  if (!allow(`unlock:${userId}`, { limit: 5, windowMs: 10 * 60 * 1000 })) return { ok: false, error: 'too_many_attempts' };
  const me = await verifyPassword(userId, password);
  if (!me) return { ok: false, error: 'not_signed_in' };
  if (me === 'wrong_current' || me === 'reauth_required') return { ok: false, error: me };
  // Without 2FA the password is all a step-up asks for, so it counts as one too.
  const kind = await stepUpKind(userId);
  await grantUnlock(userId, kind === 'password' ? 'password' : kind === 'sign_in' ? 'recent_sign_in' : undefined);
  revalidatePath('/[locale]/(dashboard)/invoices', 'layout');
  return { ok: true, data: undefined };
}

/** Closes locked invoices again before the window runs out. */
export async function relockInvoices(): Promise<ActionResult> {
  await revokeUnlock();
  revalidatePath('/[locale]/(dashboard)/invoices', 'layout');
  return { ok: true, data: undefined };
}

export async function issueInvoice(id: string) {
  return run<{ id: string; invoiceNumber: string }>(`/api/v1/invoices/${id}/issue`);
}

export async function sendInvoice(id: string) {
  return run<unknown>(`/api/v1/invoices/${id}/send`);
}

/** Sends an issued invoice or credit note over Peppol (a human click, never automatic). */
export async function sendViaPeppol(id: string) {
  return run<{ current: { status: string; statusReason: string | null } | null }>(`/api/v1/invoices/${id}/einvoice`);
}

/** Registers the company on Peppol; a provider that verifies the company first answers with a link. */
export async function registerPeppol() {
  return run<{ participant: { status: string; actionUrl: string | null; lastError: string | null } }>('/api/v1/tenants/me/einvoicing/register');
}

export async function sendReminder(id: string) {
  return run<unknown>(`/api/v1/invoices/${id}/remind`);
}

export async function markInvoicePaid(id: string, paidAt?: string, amount?: number, net: { fee?: number; receivedCzk?: number } = {}) {
  return run<unknown>(
    `/api/v1/invoices/${id}/mark-paid`,
    json('POST', {
      ...(paidAt ? { paid_at: paidAt } : {}),
      ...(amount ? { amount } : {}),
      ...(net.fee ? { fee: net.fee } : {}),
      ...(net.receivedCzk ? { received_czk: net.receivedCzk } : {})
    })
  );
}

export async function markInvoiceUnpaid(id: string) {
  return run<unknown>(`/api/v1/invoices/${id}/mark-unpaid`);
}

export async function cancelInvoice(id: string) {
  return run<unknown>(`/api/v1/invoices/${id}/cancel`);
}

/** New secret client link; the old /i/{token} address stops working. */
export async function rotateInvoiceLink(id: string) {
  return run<{ id: string; publicToken: string; link: string }>(`/api/v1/invoices/${id}/public-link/rotate`);
}

/** The custom name in front of the client link's key; null goes back to the Settings prefix. The key does not change. */
export async function setInvoiceLinkName(id: string, slug: string | null) {
  return run<{ id: string; publicSlug: string | null; link: string; defaultLink: string }>(`/api/v1/invoices/${id}/public-link`, json('PATCH', { slug }));
}

/** Sends the draft to the customer to fill in their own billing details (a fresh /d/{token} link each time). */
export async function requestBuyerDetails(
  id: string,
  email: string,
  autoIssue: boolean,
  required?: ('email' | 'phone' | 'ico' | 'dic')[],
  saveAsDefault = false
) {
  return run<{ token: string; link?: string; url: string; emailed: boolean; autoIssue: boolean }>(
    `/api/v1/invoices/${id}/buyer-details-request`,
    json('POST', { email: email.trim() || undefined, autoIssue, required, saveAsDefault })
  );
}

/** Closes the request; the customer's link stops working at once. */
export async function cancelBuyerDetails(id: string) {
  return run<unknown>(`/api/v1/invoices/${id}/buyer-details-request`, { method: 'DELETE' });
}

/** Důvěrný režim: attaches the contact this browser encrypted from the customer's own details. */
export async function resolveBuyerDetailsPending(id: string, contactId: string) {
  return run<{ ok: true }>(`/api/v1/invoices/${id}/buyer-details-pending`, json('POST', { contactId }));
}

/** `sealed`: a credit note of a sealed invoice, negated and sealed again in the browser (lib/vault/credit-note.ts). */
export async function convertInvoice(
  id: string,
  to: 'invoice' | 'proforma' | 'credit_note',
  sealed?: { enc_amounts: string; item_enc_amounts: string[] }
) {
  return run<{ id: string }>(`/api/v1/invoices/${id}/convert`, json('POST', { to, ...sealed }));
}

/** The document's envelopes, in item order, for a credit note built in the browser. */
export async function creditNoteSource(id: string) {
  return run<{ reverseCharge: boolean; encAmounts: string | null; items: { encAmounts: string | null }[] }>(
    `/api/v1/invoices/${id}/duplicate`,
    { method: 'GET' }
  );
}

export async function deleteInvoice(id: string) {
  return run<unknown>(`/api/v1/invoices/${id}`, { method: 'DELETE' });
}

export async function saveInvoiceAsTemplate(id: string, name: string) {
  return run<{ id: string }>(`/api/v1/invoice-templates/from-invoice/${id}`, json('POST', { name }));
}

/** NestJS error bodies are `{ message: string | string[] }`; surface that text. */
const SEND_BLOCK_CODES = ['EMAIL_DAILY_LIMIT', 'EMAIL_PAUSED', 'ACCOUNT_SUSPENDED'] as const;

async function backendMessage(error: unknown): Promise<string> {
  if (error instanceof ApiError) {
    try {
      const body = JSON.parse(error.body || '{}') as { message?: unknown; error?: unknown; code?: unknown };
      // Anti-abuse blocks from the sending guard carry a stable code; show a translated reason.
      const code = SEND_BLOCK_CODES.find((c) => c === body.code);
      if (code) return (await getTranslations('invoices.sendBlocked'))(code);
      const documentsOut = await documentsOutText(error.body);
      if (documentsOut) return documentsOut;
      const refusal = await issueRefusalText(error.body);
      if (refusal) return refusal;
      const message = Array.isArray(body.message) ? body.message.join(', ') : body.message;
      if (typeof message === 'string' && message) return message;
      if (typeof body.error === 'string') return body.error;
    } catch {
      // not JSON
    }
    return `HTTP ${error.status}`;
  }
  return String(error);
}
