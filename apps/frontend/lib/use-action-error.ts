'use client';

import { useTranslations } from 'next-intl';
import { useCallback } from 'react';

/**
 * Turns what a server action reports on failure (a backend snake_case code, Nest's English
 * message or `HTTP 500`) into a sentence in the user's language. Unknown codes fall back to
 * the caller's generic text instead of showing the raw code, which reads like a crash.
 */
export function useActionError() {
  const t = useTranslations('common.actionErrors');
  const tLock = useTranslations('recordLock.errors');
  return useCallback(
    (error: string | undefined, fallback: string): string => {
      const code = error ?? '';
      if (/^[a-z_]+$/.test(code)) {
        if (t.has(code)) return t(code);
        if (tLock.has(code)) return tLock(code);
      }
      if (/^HTTP 5\d\d$/.test(code)) return t('server_error');
      if (code === 'HTTP 403' || /read-only|doesn't allow/i.test(code)) return t('forbidden');
      if (code === 'HTTP 404' || code === 'Not Found') return t('not_found');
      return fallback;
    },
    [t, tLock]
  );
}
