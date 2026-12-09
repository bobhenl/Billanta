'use client';

import { useState } from 'react';
import { Bot, Loader2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { ConfirmModal } from '@/components/modal';
import { toast } from '@/components/toaster';
import { buttonClass } from '@/lib/ui-classes';
import { disconnectAssistant } from './actions';

export interface AssistantConnection {
  id: string;
  appName: string;
  createdAt: string;
  lastUsedAt: string | null;
}

/** Assistants signed in over OAuth (Claude, Cursor…): when, last use, and Disconnect, which stops their tokens at once. */
export function AssistantConnections({ initial, canRevoke }: { initial: AssistantConnection[]; canRevoke: boolean }) {
  const t = useTranslations('settings.integrationsHub.assistant.connections');
  const locale = useLocale();
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const [list, setList] = useState(initial);
  const [confirm, setConfirm] = useState<AssistantConnection | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function revoke(item: AssistantConnection) {
    setConfirm(null);
    setBusy(item.id);
    const result = await disconnectAssistant(item.id);
    setBusy(null);
    if (!result.ok) return toast({ text: t('failed'), tone: 'err' });
    setList((current) => current.filter((c) => c.id !== item.id));
    toast({ text: t('done', { app: item.appName }), tone: 'ok' });
  }

  return (
    <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
      <h2 className="font-bold">{t('title')}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t('hint')}</p>
      {list.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">{t('empty')}</p>
      ) : (
        <ul className="mt-3 divide-y divide-border">
          {list.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-3 py-3">
              <Bot className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sm font-bold">{item.appName}</span>
                <span className="block text-xs text-muted-foreground">
                  {t('connectedAt', { date: dates.format(new Date(item.createdAt)) })} ·{' '}
                  {item.lastUsedAt ? t('lastUsed', { date: dates.format(new Date(item.lastUsedAt)) }) : t('neverUsed')}
                </span>
              </span>
              {canRevoke && (
                <button type="button" className={buttonClass.secondary} disabled={busy === item.id} onClick={() => setConfirm(item)}>
                  {busy === item.id && <Loader2 className="h-4 w-4 animate-spin" />}
                  {t('revoke')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <ConfirmModal
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        onConfirm={() => confirm && revoke(confirm)}
        title={t('confirmTitle')}
        body={confirm ? t('confirmBody', { app: confirm.appName }) : null}
        confirmLabel={t('revoke')}
        backLabel={t('cancel')}
        danger
      />
    </section>
  );
}
