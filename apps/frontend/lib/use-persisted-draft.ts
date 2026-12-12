'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useDraftScope } from '@/components/draft-scope';
import {
  DAY_MS,
  browserStore,
  createSaveGate,
  dashboardDraftKey,
  dashboardDraftPolicy,
  readDraft,
  removeDraft,
  removeDrafts,
  tenantDraftPrefix,
  toolDraftKey,
  writeDraft
} from './persisted-draft';

/** How long an unsaved dashboard form comes back (the brief for drafts: three days). */
export const DASHBOARD_DRAFT_MAX_AGE = 3 * DAY_MS;
/** sessionStorage dies with the tab anyway; this only bounds a tab kept open for days. */
const TOOL_DRAFT_MAX_AGE = 7 * DAY_MS;

interface DraftOptions<T> {
  /** Everything the form needs to come back, JSON-serialisable. */
  state: T;
  /** Puts a stored draft back into the form; called once, after mount. */
  onRestore: (draft: T) => void;
  /** Worth keeping? Default: the state differs from the form's first render. */
  hasContent?: (draft: T) => boolean;
  /**
   * False: neither kept nor restored (a form opened from a copy, a template,
   * an AI prompt or a prefill starts fresh, and must not overwrite the
   * unfinished blank one either).
   */
  enabled?: boolean;
  /** False: keep what is typed, but do not bring a stored draft back (a URL preset wins). */
  restore?: boolean;
}

export interface PersistedDraft {
  /** The form came back from a stored draft. */
  restored: boolean;
  /** "Start over": forget the draft and reload the form empty. */
  discard: () => void;
  /** After a successful save: the draft is done. */
  clear: () => void;
}

/**
 * Saves a form's state on every change and brings it back after a reload.
 * Use `useToolDraft` or `useDashboardDraft`; the dashboard one is the only way
 * to a localStorage key, so the "Důvěrný režim" check cannot be forgotten.
 */
function usePersistedDraft<T>(
  key: string | null,
  kind: 'session' | 'local',
  maxAgeMs: number,
  { state, onRestore, hasContent, enabled = true, restore = true }: DraftOptions<T>
): PersistedDraft {
  const active = enabled && key !== null;
  const json = JSON.stringify(state);
  const initial = useRef(json);
  const contentOf = (data: T) => (hasContent ? hasContent(data) : JSON.stringify(data) !== initial.current);
  const contentRef = useRef(contentOf);
  contentRef.current = contentOf;
  const onRestoreRef = useRef(onRestore);
  onRestoreRef.current = onRestore;
  const [gate] = useState(createSaveGate);
  const clearedAt = useRef<string | null>(null);
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    const store = browserStore(kind);
    if (!active || !restore || !store) return;
    const draft = readDraft<T>(store, key!, maxAgeMs, (d) => contentRef.current(d));
    if (draft === null) return;
    onRestoreRef.current(draft);
    setRestored(true);
    // Once per form: the key does not change while it is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!gate(json) || !active || json === clearedAt.current) return;
    clearedAt.current = null;
    const store = browserStore(kind);
    if (store) writeDraft(store, key!, JSON.parse(json) as T, (d) => contentRef.current(d));
  }, [json, active, key, kind, gate]);

  const discard = useCallback(() => {
    const store = browserStore(kind);
    if (store && key) removeDraft(store, key);
    window.location.reload();
  }, [kind, key]);

  const clear = useCallback(() => {
    const store = browserStore(kind);
    if (store && key) removeDraft(store, key);
    // The form often stays on screen a moment after saving; that state is not a new draft.
    clearedAt.current = json;
    setRestored(false);
  }, [kind, key, json]);

  return { restored, discard, clear };
}

/** A public calculator's inputs: back after a reload or a restored tab, gone in a new visit. */
export function useToolDraft<T>(tool: string, options: DraftOptions<T>): PersistedDraft {
  return usePersistedDraft(toolDraftKey(tool), 'session', TOOL_DRAFT_MAX_AGE, options);
}

/**
 * A dashboard form's unsaved input, per company, member and record, for three
 * days. Never for a company with "Důvěrný režim": the draft would be the
 * plaintext the vault keeps off disk, so its old drafts are removed instead.
 */
export function useDashboardDraft<T>(form: string, recordId: string | null | undefined, options: DraftOptions<T>): PersistedDraft {
  const scope = useDraftScope();
  const policy = dashboardDraftPolicy(scope);
  useEffect(() => {
    const store = browserStore('local');
    if (policy === 'purge' && store) removeDrafts(store, tenantDraftPrefix(scope.tenantId!));
  }, [policy, scope.tenantId]);
  const key = policy === 'keep' ? dashboardDraftKey(scope, form, recordId) : null;
  return usePersistedDraft(key, 'local', DASHBOARD_DRAFT_MAX_AGE, { ...options, enabled: options.enabled !== false && policy === 'keep' });
}

/** A preset in the address (`?country=sk`) wins over a stored draft. */
export function hasUrlParam(name: string): boolean {
  try {
    return new URLSearchParams(window.location.search).has(name);
  } catch {
    return false;
  }
}
