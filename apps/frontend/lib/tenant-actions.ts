'use server';

import { cookies, headers, type UnsafeUnwrappedCookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { ACTIVE_TENANT_COOKIE, ApiError, apiFetch, apiFetchAs, fetchMyCompanies, type CurrentTenant } from './api-client';
import { clientIp } from './client-ip';
import { TOS_VERSION } from './tos';

export type TenantActionResult = { ok: true; id: string; countryNotSet?: boolean } | { ok: false; error: string };

const ONE_YEAR_S = 60 * 60 * 24 * 365;

function rememberActive(id: string) {
  (cookies() as unknown as UnsafeUnwrappedCookies).set(ACTIVE_TENANT_COOKIE, id, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: ONE_YEAR_S
  });
}

/** Makes `id` the active company — only one the signed-in user belongs to. */
export async function switchTenant(id: string): Promise<TenantActionResult> {
  const { tenants } = await fetchMyCompanies();
  if (!tenants.some((t) => t.id === id)) return { ok: false, error: 'not_member' };
  rememberActive(id);
  revalidatePath('/', 'layout');
  return { ok: true, id };
}

/**
 * Creates another company owned by the signed-in user and switches to it.
 * `country` is its tax country: the backend creates every company as Czech,
 * so any other choice is set right after, as onboarding does.
 */
export async function createTenant(companyName: string, tosAccepted: boolean, country?: string): Promise<TenantActionResult> {
  const name = companyName.trim();
  if (!name) return { ok: false, error: 'name_required' };
  if (name.length > 200) return { ok: false, error: 'name_too_long' };
  if (!tosAccepted) return { ok: false, error: 'tos_required' };
  try {
    // JWT-only endpoint; the X-Tenant-Id apiFetch adds is ignored there.
    // The visitor's IP goes along because the backend only sees this server's
    // address, and the welcome trial counts IPs as an abuse signal.
    const ip = clientIp({ headers: await headers() });
    const created = await apiFetch<CurrentTenant>('/api/v1/me/tenants', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(ip ? { 'x-guest-ip': ip } : {}) },
      body: JSON.stringify({ companyName: name, tosVersion: TOS_VERSION })
    });
    rememberActive(created.id);
    revalidatePath('/', 'layout');
    const wanted = country?.trim().toUpperCase();
    if (wanted && wanted !== 'CZ') {
      try {
        await apiFetchAs(created.id, '/api/v1/tenants/me', {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ country: wanted })
        });
      } catch {
        // The company exists; the welcome screen asks for the country again.
        return { ok: true, id: created.id, countryNotSet: true };
      }
    }
    return { ok: true, id: created.id };
  } catch (error) {
    if (error instanceof ApiError && error.status === 400 && error.body.includes('tenant_limit')) {
      return { ok: false, error: 'tenant_limit' };
    }
    return { ok: false, error: 'generic' };
  }
}
