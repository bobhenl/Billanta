'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { ChevronUp, MessageSquareText } from 'lucide-react';
import { useSession } from 'next-auth/react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { toast } from '@/components/toaster';
import { fetchMyFeedback, setFeedbackEmails, submitFeedback, voteFeedback } from '@/lib/feedback-actions';
import {
  FEEDBACK_BODY,
  FEEDBACK_STATUS_TONE,
  FEEDBACK_STATUSES,
  FEEDBACK_SUBJECT,
  isVotable,
  type FeedbackKind,
  type FeedbackStatus,
  type MyFeedback,
  type PublicFeedbackItem
} from '@/lib/feedback';
import { intlLocale } from '@/i18n/locales';
import { buttonClass, inputClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';

type View = 'board' | 'roadmap';
type Sort = 'votes' | 'new';

const KNOWN_ERRORS = ['rate_limited', 'voting_closed', 'not_signed_in'];

/**
 * The interactive part of /feedback. The list comes from the server (static,
 * refreshed every minute); filtering, sorting and the roadmap view happen
 * here, so the page stays cacheable. A signed-in user also gets their own
 * votes, their own items (with the review state only they can see), the
 * form and the status e-mail switch.
 */
export function FeedbackBoard({ items: initial }: { items: PublicFeedbackItem[] }) {
  const t = useTranslations('feedback');
  const locale = useLocale();
  const signedIn = useSession().status === 'authenticated';
  const [items, setItems] = useState(initial);
  const [view, setView] = useState<View>('board');
  const [status, setStatus] = useState<FeedbackStatus | 'all'>('all');
  const [sort, setSort] = useState<Sort>('votes');
  const [me, setMe] = useState<MyFeedback | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!signedIn) return;
    fetchMyFeedback().then((r) => r.ok && setMe(r.data));
  }, [signedIn]);

  const voted = useMemo(() => new Set(me?.votedIds ?? []), [me]);
  const errorText = (code: string) => (KNOWN_ERRORS.includes(code) ? t(`errors.${code}`) : t('errors.generic'));

  const shown = useMemo(() => {
    const list = status === 'all' ? items : items.filter((i) => i.status === status);
    return [...list].sort((a, b) => (sort === 'new' ? b.createdAt.localeCompare(a.createdAt) : b.votes - a.votes || b.createdAt.localeCompare(a.createdAt)));
  }, [items, status, sort]);

  const vote = (item: PublicFeedbackItem) => {
    if (!signedIn) {
      toast({ text: t('signInToVote'), tone: 'info', href: `/login?next=${encodeURIComponent('/feedback')}`, linkLabel: t('signIn') });
      return;
    }
    startTransition(async () => {
      const res = await voteFeedback(item.id);
      if (!res.ok) {
        toast({ text: errorText(res.error), tone: 'err' });
        return;
      }
      setItems((list) => list.map((i) => (i.id === item.id ? { ...i, votes: res.data.votes } : i)));
      setMe((m) => m && { ...m, votedIds: res.data.voted ? [...m.votedIds, item.id] : m.votedIds.filter((v) => v !== item.id) });
    });
  };

  const date = (iso: string) => new Intl.DateTimeFormat(intlLocale(locale), { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));

  const card = (item: PublicFeedbackItem, compact = false) => (
    <li key={item.id} className="flex gap-3 rounded-xl border border-border bg-card p-4">
      {!compact && (
        <button
          type="button"
          onClick={() => vote(item)}
          disabled={pending || !isVotable(item.status)}
          aria-pressed={voted.has(item.id)}
          aria-label={t('vote', { count: item.votes })}
          title={isVotable(item.status) ? t('voteHint') : t('errors.voting_closed')}
          className={cn(
            'flex h-14 w-12 shrink-0 flex-col items-center justify-center rounded-lg border text-sm font-bold transition-colors disabled:cursor-not-allowed',
            voted.has(item.id) ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:border-primary/40 hover:text-foreground'
          )}
        >
          <ChevronUp className="h-4 w-4" aria-hidden="true" />
          {item.votes}
        </button>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className={cn('rounded-full px-2 py-0.5 font-bold', FEEDBACK_STATUS_TONE[item.status])}>{t(`status.${item.status}`)}</span>
          <span>{t(`kind.${item.kind}`)}</span>
          <time dateTime={item.createdAt}>{date(item.createdAt)}</time>
          {compact && <span>· {t('votes', { count: item.votes })}</span>}
        </div>
        <h3 className="mt-1.5 break-words font-semibold">{item.subject}</h3>
        {!compact && <p className="mt-1 line-clamp-4 whitespace-pre-line break-words text-sm text-muted-foreground">{item.body}</p>}
        {item.adminNote && (
          <p className="mt-2 whitespace-pre-line break-words rounded-lg bg-muted/60 px-3 py-2 text-sm">
            <span className="font-semibold">{t('teamNote')}</span> {item.adminNote}
          </p>
        )}
      </div>
    </li>
  );

  const tab = (v: View) => (
    <button
      type="button"
      role="tab"
      aria-selected={view === v}
      onClick={() => setView(v)}
      className={cn('rounded-full px-4 py-1.5 text-sm font-semibold transition-colors', view === v ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}
    >
      {t(`views.${v}`)}
    </button>
  );

  return (
    <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_20rem]">
      <div className="min-w-0">
        <div role="tablist" className="inline-flex rounded-full border border-border bg-card p-1">
          {tab('board')}
          {tab('roadmap')}
        </div>

        {view === 'board' ? (
          <>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {(['all', ...FEEDBACK_STATUSES] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatus(s)}
                  aria-pressed={status === s}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                    status === s ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:text-foreground'
                  )}
                >
                  {s === 'all' ? t('filterAll') : t(`status.${s}`)}
                </button>
              ))}
              <label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
                {t('sortLabel')}
                <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="rounded-md border border-input bg-background px-2 py-1 text-xs">
                  <option value="votes">{t('sort.votes')}</option>
                  <option value="new">{t('sort.new')}</option>
                </select>
              </label>
            </div>
            {shown.length === 0 ? (
              <p className="mt-6 rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{t('empty')}</p>
            ) : (
              <ul className="mt-4 space-y-3">{shown.map((i) => card(i))}</ul>
            )}
          </>
        ) : (
          <div className="mt-4 grid gap-6 md:grid-cols-2">
            {(['planned', 'done'] as const).map((s) => {
              const column = items
                .filter((i) => i.status === s)
                .sort((a, b) => (b.statusChangedAt ?? b.createdAt).localeCompare(a.statusChangedAt ?? a.createdAt));
              return (
                <section key={s} aria-labelledby={`roadmap-${s}`}>
                  <h2 id={`roadmap-${s}`} className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    {t(`roadmap.${s}`)} ({column.length})
                  </h2>
                  {column.length === 0 ? (
                    <p className="mt-3 rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">{t('roadmap.empty')}</p>
                  ) : (
                    <ul className="mt-3 space-y-3">{column.map((i) => card(i, true))}</ul>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </div>

      <aside className="space-y-6">
        {signedIn ? (
          <FeedbackForm onSent={() => fetchMyFeedback().then((r) => r.ok && setMe(r.data))} errorText={errorText} />
        ) : (
          <div className="rounded-xl border border-border bg-card p-5">
            <h2 className="flex items-center gap-2 font-bold">
              <MessageSquareText className="h-5 w-5 text-primary" aria-hidden="true" />
              {t('form.title')}
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">{t('signInToPost')}</p>
            <Link href={`/login?next=${encodeURIComponent('/feedback')}`} className={cn(buttonClass.primary, 'mt-4 w-full')}>
              {t('signIn')}
            </Link>
          </div>
        )}

        {me && me.items.length > 0 && (
          <div className="rounded-xl border border-border bg-card p-5">
            <h2 className="font-bold">{t('mine.title')}</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {me.items.map((i) => (
                <li key={i.id} className="border-b border-border/60 pb-2 last:border-0 last:pb-0">
                  <span className="block break-words font-medium">{i.subject}</span>
                  <span className="text-xs text-muted-foreground">
                    {t(`kind.${i.kind}`)} · {i.kind === 'bug' ? t('mine.private') : t(`mine.review.${i.review}`)} · {t(`status.${i.status}`)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {me && (
          <label className="flex items-start gap-2 rounded-xl border border-border bg-card p-4 text-sm">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={me.emails}
              onChange={async (e) => {
                const enabled = e.target.checked;
                setMe({ ...me, emails: enabled });
                const res = await setFeedbackEmails(enabled);
                if (!res.ok) {
                  setMe((m) => m && { ...m, emails: !enabled });
                  toast({ text: errorText(res.error), tone: 'err' });
                }
              }}
            />
            <span>{t('emails')}</span>
          </label>
        )}
      </aside>
    </div>
  );
}

function FeedbackForm({ onSent, errorText }: { onSent: () => void; errorText: (code: string) => string }) {
  const t = useTranslations('feedback');
  const locale = useLocale();
  const [kind, setKind] = useState<FeedbackKind>('idea');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const valid = subject.trim().length >= FEEDBACK_SUBJECT.min && body.trim().length >= FEEDBACK_BODY.min;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    // The page the user came from, when it is ours: it helps with bug reports. The backend keeps the path only.
    const from = document.referrer.startsWith(window.location.origin) ? document.referrer : null;
    const res = await submitFeedback({ kind, subject: subject.trim(), body: body.trim(), page_url: from, locale });
    setBusy(false);
    if (!res.ok) {
      toast({ text: errorText(res.error), tone: 'err' });
      return;
    }
    toast({ text: kind === 'bug' ? t('form.sentBug') : t('form.sent'), tone: 'ok' });
    setSubject('');
    setBody('');
    onSent();
  };

  return (
    <form onSubmit={submit} className="rounded-xl border border-border bg-card p-5">
      <h2 className="flex items-center gap-2 font-bold">
        <MessageSquareText className="h-5 w-5 text-primary" aria-hidden="true" />
        {t('form.title')}
      </h2>
      <fieldset className="mt-3 flex flex-wrap gap-2">
        <legend className="sr-only">{t('form.kind')}</legend>
        {(['idea', 'bug', 'other'] as const).map((k) => (
          <label
            key={k}
            className={cn(
              'cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold',
              kind === k ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'
            )}
          >
            <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" />
            {t(`kind.${k}`)}
          </label>
        ))}
      </fieldset>
      {kind === 'bug' && <p className="mt-2 text-xs text-muted-foreground">{t('form.bugPrivate')}</p>}
      <label className="mt-3 block text-sm font-medium">
        {t('form.subject')}
        <input
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          minLength={FEEDBACK_SUBJECT.min}
          maxLength={FEEDBACK_SUBJECT.max}
          required
          className={cn(inputClass, 'mt-1')}
        />
      </label>
      <label className="mt-3 block text-sm font-medium">
        {t('form.body')}
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          minLength={FEEDBACK_BODY.min}
          maxLength={FEEDBACK_BODY.max}
          required
          rows={5}
          className={cn(inputClass, 'mt-1 resize-y')}
        />
      </label>
      <p className="mt-2 text-xs text-muted-foreground">{t('form.review')}</p>
      <button type="submit" disabled={!valid || busy} className={cn(buttonClass.primary, 'mt-4 w-full')}>
        {t('form.send')}
      </button>
    </form>
  );
}
