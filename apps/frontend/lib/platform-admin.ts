import { notFound } from 'next/navigation';
import { ApiError, apiFetch } from '@/lib/api-client';

/**
 * For staff pages that need no backend data of their own. The backend has
 * no "am I staff" endpoint, so this asks for the smallest list behind
 * PlatformAdminGuard. Anyone else gets a 404, as on the other admin pages.
 */
/** A staff-only GET (`/api/v1/admin/...`); anyone else gets the 404 page. */
export async function platformAdminFetch<T>(path: string): Promise<T> {
  try {
    return await apiFetch<T>(`/api/v1/admin${path}`);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403 || error.status === 404)) notFound();
    throw error;
  }
}

export async function requirePlatformAdmin(): Promise<void> {
  try {
    await apiFetch<unknown>('/api/v1/admin/partners');
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403 || error.status === 404)) notFound();
    throw error;
  }
}

/**
 * Whether to show the /admin shortcut in the account menu. Same list as the
 * backend's PlatformAdminGuard (both read PLATFORM_ADMIN_EMAILS from the
 * shared .env); this only decides a menu item, the backend guards the data.
 */
export function isPlatformAdminEmail(email: string | null | undefined, raw = process.env.PLATFORM_ADMIN_EMAILS ?? ''): boolean {
  if (!email) return false;
  const list = raw.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  return list.includes(email.trim().toLowerCase());
}
