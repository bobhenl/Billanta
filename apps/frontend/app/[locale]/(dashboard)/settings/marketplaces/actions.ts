'use server';

import { revalidatePath } from 'next/cache';
import { apiFetch } from '@/lib/api-client';
import { backendMessage } from '@/lib/action-error';
import type { MarketplaceConnection, MarketplaceOrderRow, SyncSummary } from './types';

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

const PAGE = '/[locale]/(dashboard)/settings/marketplaces';
const json = (body: unknown): RequestInit => ({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

async function run<T>(call: () => Promise<T>, revalidate = true): Promise<Result<T>> {
  try {
    const data = await call();
    if (revalidate) revalidatePath(PAGE, 'page');
    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: backendMessage(error) };
  }
}

/** Creates a pending connection and returns the Allegro consent page to send the user to. */
export async function startAllegro(input: { sandbox: boolean; label: string }): Promise<Result<{ url: string }>> {
  return run(() => apiFetch<{ url: string }>('/api/v1/marketplaces/allegro/authorize', { method: 'POST', ...json(input) }), false);
}

/** Kaufland and eMAG keys; the backend checks them with one call before it saves them. */
export async function connectWithKeys(input: {
  marketplace: 'kaufland' | 'emag';
  label: string;
  region: string;
  credentials: Record<string, string>;
}): Promise<Result<MarketplaceConnection>> {
  return run(() => apiFetch<MarketplaceConnection>('/api/v1/marketplaces/connect', { method: 'POST', ...json(input) }));
}

export async function updateConnection(
  id: string,
  patch: { label?: string | null; enabled?: boolean; autoIssue?: boolean; autoIssueDailyCap?: number; ossEnabled?: boolean }
): Promise<Result<MarketplaceConnection>> {
  return run(() => apiFetch<MarketplaceConnection>(`/api/v1/marketplaces/${encodeURIComponent(id)}`, { method: 'PATCH', ...json(patch) }));
}

/** Forgets the credentials; the order records stay, so reconnecting never invoices an order twice. */
export async function disconnect(id: string): Promise<Result<null>> {
  return run(async () => {
    await apiFetch(`/api/v1/marketplaces/${encodeURIComponent(id)}`, { method: 'DELETE' });
    return null;
  });
}

export async function syncNow(id: string): Promise<Result<SyncSummary & { connection: MarketplaceConnection }>> {
  return run(() => apiFetch<SyncSummary & { connection: MarketplaceConnection }>(`/api/v1/marketplaces/${encodeURIComponent(id)}/sync`, { method: 'POST' }));
}

export async function listOrders(id: string): Promise<Result<MarketplaceOrderRow[]>> {
  return run(() => apiFetch<MarketplaceOrderRow[]>(`/api/v1/marketplaces/${encodeURIComponent(id)}/orders`), false);
}
