/**
 * Unsaved form input kept in the browser, so a reload does not wipe it. iOS
 * Safari reloads a tab it dropped from memory, and every input here is React
 * state only. The React side is `usePersistedDraft` (lib/use-persisted-draft.ts);
 * this file is the storage logic it runs, kept free of React so it can be tested.
 *
 * Keys all start with DRAFT_PREFIX, so sign-out can wipe them in one sweep.
 * Dashboard keys carry the company and the member, so a shared computer never
 * offers one member's invoice to another.
 */

export const DRAFT_PREFIX = 'billanta.draft.';
export const DAY_MS = 86_400_000;

/** The part of `Storage` the drafts use; a fake one stands in for it in tests. */
export type DraftStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

/** Who the dashboard drafts belong to, from the dashboard layout (components/draft-scope.tsx). */
export interface DraftScope {
  tenantId: string | null;
  userId: string | null;
  /**
   * The company has "Důvěrný režim" (E2EE) on. Null when its status could not
   * be loaded: then nothing is kept either, because a draft would hold the
   * plaintext the vault exists to keep off disk.
   */
  confidential: boolean | null;
}

interface Envelope<T> {
  savedAt: number;
  data: T;
}

/** A public tool's inputs (sessionStorage, no owner). */
export function toolDraftKey(tool: string): string {
  return `${DRAFT_PREFIX}tool.${tool}`;
}

/** Every dashboard draft of one company, whichever member wrote it. */
export function tenantDraftPrefix(tenantId: string): string {
  return `${DRAFT_PREFIX}${tenantId}.`;
}

/** A dashboard form's draft: per company, member, form and edited record ("new" while creating). */
export function dashboardDraftKey(scope: DraftScope, form: string, recordId?: string | null): string | null {
  if (!scope.tenantId || !scope.userId) return null;
  return `${tenantDraftPrefix(scope.tenantId)}${scope.userId}.${form}.${recordId || 'new'}`;
}

/**
 * What a dashboard form may do with drafts: keep them only for a known member of
 * a company known not to encrypt; for an encrypting one, also remove the drafts
 * kept before it was turned on.
 */
export function dashboardDraftPolicy(scope: DraftScope): 'keep' | 'skip' | 'purge' {
  if (scope.confidential === true) return scope.tenantId ? 'purge' : 'skip';
  return scope.confidential === false && scope.tenantId && scope.userId ? 'keep' : 'skip';
}

export function draftExpired(savedAt: number, now: number, maxAgeMs: number): boolean {
  return !Number.isFinite(savedAt) || savedAt > now || now - savedAt >= maxAgeMs;
}

/**
 * The stored draft, or null. An expired, unreadable or empty one is removed
 * on the way, so it does not come back on the next visit either.
 */
export function readDraft<T>(store: DraftStore, key: string, maxAgeMs: number, hasContent: (data: T) => boolean, now = Date.now()): T | null {
  try {
    const raw = store.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Envelope<T>> | null;
    if (parsed && typeof parsed.savedAt === 'number' && parsed.data !== undefined && !draftExpired(parsed.savedAt, now, maxAgeMs) && hasContent(parsed.data)) {
      return parsed.data;
    }
    store.removeItem(key);
  } catch {
    // Blocked storage (private mode) or a draft from an older shape: start empty.
    removeDraft(store, key);
  }
  return null;
}

/** Keeps the draft, or removes it once the form holds nothing worth keeping. */
export function writeDraft<T>(store: DraftStore, key: string, data: T, hasContent: (data: T) => boolean, now = Date.now()): void {
  try {
    if (hasContent(data)) store.setItem(key, JSON.stringify({ savedAt: now, data } satisfies Envelope<T>));
    else store.removeItem(key);
  } catch {
    // Full or blocked storage: the form still works, it just is not kept.
  }
}

export function removeDraft(store: DraftStore, key: string): void {
  try {
    store.removeItem(key);
  } catch {
    // Blocked storage: nothing was kept either.
  }
}

/** Removes every draft under a prefix (sign-out: all of them; an encrypting company: its own). */
export function removeDrafts(store: DraftStore, prefix = DRAFT_PREFIX): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k?.startsWith(prefix)) keys.push(k);
    }
    for (const k of keys) store.removeItem(k);
  } catch {
    // Blocked storage: nothing was kept either.
  }
}

/**
 * Decides which renders get saved. The first one shows the form from before
 * the restore (its empty initial state) and would delete the draft about to
 * come back; React's dev double effects repeat that same snapshot once more.
 * So nothing is saved until the snapshot first differs from the initial one.
 * After that every change counts, an emptied form included (it removes the draft).
 */
export function createSaveGate(): (snapshot: string) => boolean {
  let initial: string | null = null;
  let changed = false;
  return (snapshot) => {
    if (initial === null) {
      initial = snapshot;
      return false;
    }
    if (!changed && snapshot === initial) return false;
    changed = true;
    return true;
  };
}

/** Anything typed: a non-blank string somewhere in the value. Numbers and flags alone are defaults, not input. */
export function hasTypedText(value: unknown): boolean {
  if (typeof value === 'string') return value.trim() !== '';
  if (Array.isArray(value)) return value.some(hasTypedText);
  if (value && typeof value === 'object') return Object.values(value).some(hasTypedText);
  return false;
}

/** The browser's storage, or null where it is blocked (Safari private mode, a sandboxed frame) or on the server. */
export function browserStore(kind: 'session' | 'local'): DraftStore | null {
  try {
    if (typeof window === 'undefined') return null;
    return kind === 'session' ? window.sessionStorage : window.localStorage;
  } catch {
    return null;
  }
}

/** On sign-out: no draft outlives the session on a shared computer. */
export function clearAllDrafts(): void {
  for (const kind of ['local', 'session'] as const) {
    const store = browserStore(kind);
    if (store) removeDrafts(store);
  }
}
