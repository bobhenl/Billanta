'use client';

import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import type { PersistedDraft } from '@/lib/use-persisted-draft';

export type DraftKind = 'invoice' | 'edit' | 'bulk' | 'recurring' | 'contact' | 'expense' | 'message' | 'settings';

/** "You are continuing …" over a form that came back from a stored draft, with "Start over". */
export function DraftNotice({ draft, kind, className }: { draft: PersistedDraft; kind: DraftKind; className?: string }) {
  const t = useTranslations('drafts');
  if (!draft.restored) return null;
  return (
    <div role="status" className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm', className)}>
      <p className="min-w-0 flex-1">{t(`restored.${kind}`)}</p>
      <button type="button" className="text-xs font-semibold text-muted-foreground hover:text-foreground hover:underline" onClick={draft.discard}>
        {t('discard')}
      </button>
    </div>
  );
}
