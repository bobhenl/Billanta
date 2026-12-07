'use client';

import { useEffect, useRef, useState } from 'react';
import { Gift } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { ChangelogKindBadge } from '@/components/changelog-kind-badge';
import { fetchMyChangelog, markChangelogSeen } from '@/lib/changelog-actions';
import { formatChangelogDate, type MyChangelog } from '@/lib/changelog';
import { cn } from '@/lib/utils';

/**
 * "Novinky" next to the bell: a dot while something shipped since the user
 * last opened it (users.last_seen_changelog_at), and a panel with the
 * latest changelog entries. Opening the panel clears the dot. Loaded once
 * per page load; a release is not urgent enough to poll for.
 */
export function WhatsNew() {
  const t = useTranslations('whatsNew');
  const locale = useLocale();
  const [data, setData] = useState<MyChangelog | null>(null);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchMyChangelog(locale).then((d) => d && setData(d));
  }, [locale]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const unseen = data?.unseen ?? 0;
  // Entries published after the last visit get a highlight while the panel is open.
  const seenBefore = useRef<string | null>(null);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && data) {
      seenBefore.current = data.lastSeenAt;
      if (unseen > 0) {
        setData({ ...data, unseen: 0 });
        markChangelogSeen();
      }
    }
  };

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-label={unseen ? t('buttonUnseen', { count: unseen }) : t('button')}
        title={t('button')}
        aria-expanded={open}
        className="relative flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
      >
        <Gift className="h-[18px] w-[18px]" aria-hidden="true" />
        {unseen > 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-primary ring-2 ring-background" aria-hidden="true" />}
      </button>

      {open && (
        <div className="anim-pop absolute right-0 top-10 z-50 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-border bg-card shadow-xl">
          <div className="border-b border-border px-3 py-2 text-sm font-bold">{t('title')}</div>
          <div className="max-h-[60vh] overflow-y-auto">
            {data === null && <p className="px-3 py-6 text-center text-sm text-muted-foreground">…</p>}
            {data?.entries.length === 0 && <p className="px-3 py-8 text-center text-sm text-muted-foreground">{t('empty')}</p>}
            {data?.entries.map((e) => (
              <Link
                key={e.seriesKey}
                // The newest few are on the main page (lib/changelog-pages.ts); no page per entry any more.
                href={`/changelog#${e.seriesKey}`}
                onClick={() => setOpen(false)}
                className={cn(
                  'block border-b border-border/60 px-3 py-2.5 transition-colors last:border-0 hover:bg-secondary/60',
                  seenBefore.current && e.publishedAt > seenBefore.current && 'bg-primary/5'
                )}
              >
                <span className="flex items-center gap-2 text-[11px] text-muted-foreground">
                  <ChangelogKindBadge kind={e.kind} label={t(`kind.${e.kind}`)} />
                  <time dateTime={e.publishedAt}>{formatChangelogDate(locale, e.publishedAt)}</time>
                </span>
                <span lang={e.locale === locale ? undefined : e.locale} className="mt-1 block text-sm font-semibold">
                  {e.title}
                </span>
                {e.excerpt && (
                  <span lang={e.locale === locale ? undefined : e.locale} className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">
                    {e.excerpt}
                  </span>
                )}
              </Link>
            ))}
          </div>
          <Link
            href="/changelog"
            onClick={() => setOpen(false)}
            className="block border-t border-border px-3 py-2 text-center text-sm font-semibold text-primary hover:bg-secondary/60"
          >
            {t('all')}
          </Link>
        </div>
      )}
    </div>
  );
}
