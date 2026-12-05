import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { FeedbackModeration } from '@/components/admin-feedback';
import { InfoHint } from '@/components/info-hint';
import { Link } from '@/i18n/navigation';
import type { AdminFeedbackItem, FeedbackReview } from '@/lib/feedback';
import { platformAdminFetch } from '@/lib/platform-admin';
import { NOINDEX } from '@/lib/seo';
import { cn } from '@/lib/utils';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('adminFeedback');
  return { title: t('title'), robots: NOINDEX };
}

const FILTERS = ['pending', 'approved', 'rejected', 'all'] as const;

/** Billanta staff: approve ideas for the public board, read bug reports, set statuses. */
export default async function AdminFeedbackPage({ searchParams }: { searchParams: Promise<{ review?: string }> }) {
  const t = await getTranslations('adminFeedback');
  const raw = (await searchParams).review;
  const filter = (FILTERS as readonly string[]).includes(raw ?? '') ? (raw as (typeof FILTERS)[number]) : 'pending';
  const items = await platformAdminFetch<AdminFeedbackItem[]>(`/feedback${filter === 'all' ? '' : `?review=${filter}`}`);

  return (
    <div className="mx-auto max-w-4xl">
      <InfoHint hint={t('description')}>
        <h1 className="text-2xl font-extrabold tracking-tight">{t('title')}</h1>
      </InfoHint>
      <nav className="mt-4 flex flex-wrap gap-2" aria-label={t('filter')}>
        {FILTERS.map((f) => (
          <Link
            key={f}
            href={`/admin/feedback?review=${f}`}
            aria-current={filter === f ? 'page' : undefined}
            className={cn(
              'rounded-full border px-3 py-1 text-xs font-semibold',
              filter === f ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:text-foreground'
            )}
          >
            {t(`filters.${f satisfies FeedbackReview | 'all'}`)}
          </Link>
        ))}
      </nav>
      {items.length === 0 ? (
        <p className="mt-6 rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{t('empty')}</p>
      ) : (
        <FeedbackModeration items={items} />
      )}
    </div>
  );
}
