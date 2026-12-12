'use client';

import { createContext, useContext, useEffect } from 'react';
import { browserStore, removeDrafts, tenantDraftPrefix, type DraftScope } from '@/lib/persisted-draft';

const NO_SCOPE: DraftScope = { tenantId: null, userId: null, confidential: null };
const DraftScopeContext = createContext<DraftScope>(NO_SCOPE);

export const useDraftScope = () => useContext(DraftScopeContext);

/**
 * Who the dashboard's unsaved drafts belong to (lib/persisted-draft.ts). A
 * company with "Důvěrný režim" on keeps none: drafts kept from before it was
 * turned on are removed as soon as the dashboard opens.
 */
export function DraftScopeProvider({ scope, children }: { scope: DraftScope; children: React.ReactNode }) {
  useEffect(() => {
    const store = browserStore('local');
    if (scope.confidential && scope.tenantId && store) removeDrafts(store, tenantDraftPrefix(scope.tenantId));
  }, [scope.confidential, scope.tenantId]);
  return <DraftScopeContext.Provider value={scope}>{children}</DraftScopeContext.Provider>;
}
