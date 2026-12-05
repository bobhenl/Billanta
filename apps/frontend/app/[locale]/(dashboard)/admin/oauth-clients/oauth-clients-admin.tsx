'use client';

import { type FormEvent, useState } from 'react';
import { Check, Copy, Loader2, Plus } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { toast } from '@/components/toaster';
import { copyText } from '@/lib/clipboard';
import { buttonClass, inputClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';
import { createOAuthClient, rotateOAuthClientSecret, updateOAuthClient, type OAuthClientInput } from './actions';

export interface AdminOAuthClient {
  id: string;
  clientId: string;
  name: string;
  homepageUrl: string | null;
  redirectUris: string[];
  confidential: boolean;
  secretPrefix: string | null;
  allowedScopes: string[];
  createdAt: string;
  disabledAt: string | null;
}

const SCOPES = ['read', 'write', 'invoices:issue_orders'] as const;
const EMPTY: OAuthClientInput = { name: '', homepage_url: null, redirect_uris: [], confidential: true, allowed_scopes: ['read', 'write'] };

/** Register, edit, disable and rotate platform apps. A new secret is shown once, then only its prefix. */
export function OAuthClientsAdmin({ clients }: { clients: AdminOAuthClient[] }) {
  const t = useTranslations('adminOAuthClients');
  const locale = useLocale();
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [form, setForm] = useState<OAuthClientInput>(EMPTY);
  const [urisText, setUrisText] = useState('');
  const [busy, setBusy] = useState(false);
  const [secret, setSecret] = useState<{ clientId: string; secret: string } | null>(null);
  const [copied, setCopied] = useState(false);

  function open(client: AdminOAuthClient | null) {
    setEditing(client ? client.id : 'new');
    setForm(client ? { name: client.name, homepage_url: client.homepageUrl, redirect_uris: client.redirectUris, confidential: client.confidential, allowed_scopes: client.allowedScopes } : EMPTY);
    setUrisText(client ? client.redirectUris.join('\n') : '');
  }

  function toggleScope(scope: string) {
    setForm((f) => ({ ...f, allowed_scopes: f.allowed_scopes.includes(scope) ? f.allowed_scopes.filter((s) => s !== scope) : [...f.allowed_scopes, scope] }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = { ...form, homepage_url: form.homepage_url?.trim() || null, redirect_uris: urisText.split(/\s+/).filter(Boolean) };
    setBusy(true);
    if (editing === 'new') {
      const result = await createOAuthClient(input);
      setBusy(false);
      if (!result.ok) return toast({ text: t('saveFailed', { error: result.error }), tone: 'err' });
      if (result.data.clientSecret) setSecret({ clientId: result.data.clientId, secret: result.data.clientSecret });
      else toast(t('created', { clientId: result.data.clientId }));
    } else if (editing) {
      const { confidential: _c, ...rest } = input;
      const result = await updateOAuthClient(editing, rest);
      setBusy(false);
      if (!result.ok) return toast({ text: t('saveFailed', { error: result.error }), tone: 'err' });
      toast(t('saved'));
    }
    setEditing(null);
  }

  async function setDisabled(client: AdminOAuthClient, disabled: boolean) {
    if (disabled && !window.confirm(t('confirmDisable', { name: client.name }))) return;
    const result = await updateOAuthClient(client.id, { disabled });
    if (!result.ok) toast({ text: t('saveFailed', { error: result.error }), tone: 'err' });
  }

  async function rotate(client: AdminOAuthClient) {
    if (!window.confirm(t('confirmRotate', { name: client.name }))) return;
    const result = await rotateOAuthClientSecret(client.id);
    if (!result.ok) return toast({ text: t('saveFailed', { error: result.error }), tone: 'err' });
    setSecret({ clientId: client.clientId, secret: result.data.clientSecret });
  }

  async function copySecret() {
    if (!secret) return;
    await copyText(secret.secret);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="mt-6 space-y-5">
      {secret && (
        <div className="rounded-xl border border-warning/40 bg-warning/10 p-4">
          <p className="text-sm font-semibold">{t('secretTitle', { clientId: secret.clientId })}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t('secretWarning')}</p>
          <div className="mt-3 flex items-center gap-2">
            <code className="min-w-0 flex-1 overflow-x-auto rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm">{secret.secret}</code>
            <button type="button" onClick={copySecret} className={cn(buttonClass.secondary, 'shrink-0')} aria-label={t('copy')}>
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            </button>
          </div>
          <button type="button" onClick={() => setSecret(null)} className={cn(buttonClass.primary, 'mt-3')}>
            {t('done')}
          </button>
        </div>
      )}

      {editing ? (
        <form onSubmit={submit} className="space-y-4 rounded-xl border border-border bg-card p-4 sm:p-5">
          <h2 className="font-bold">{editing === 'new' ? t('newTitle') : t('editTitle')}</h2>
          <label className="block text-sm font-medium">
            {t('fields.name')}
            <input required maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={cn(inputClass, 'mt-1.5')} />
          </label>
          <label className="block text-sm font-medium">
            {t('fields.homepage')}
            <input type="url" maxLength={500} value={form.homepage_url ?? ''} onChange={(e) => setForm({ ...form, homepage_url: e.target.value })} className={cn(inputClass, 'mt-1.5')} />
          </label>
          <label className="block text-sm font-medium">
            {t('fields.redirectUris')}
            <textarea required rows={3} value={urisText} onChange={(e) => setUrisText(e.target.value)} className={cn(inputClass, 'mt-1.5 h-auto font-mono text-xs')} />
            <span className="mt-1 block text-xs font-normal text-muted-foreground">{t('fields.redirectUrisHint')}</span>
          </label>
          {editing === 'new' && (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={form.confidential} onChange={(e) => setForm({ ...form, confidential: e.target.checked })} className="mt-0.5 accent-primary" />
              <span>
                {t('fields.confidential')}
                <span className="block text-xs text-muted-foreground">{t('fields.confidentialHint')}</span>
              </span>
            </label>
          )}
          <fieldset>
            <legend className="text-sm font-medium">{t('fields.scopes')}</legend>
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
              {SCOPES.map((scope) => (
                <label key={scope} className="flex items-center gap-2 font-mono text-xs">
                  <input type="checkbox" checked={form.allowed_scopes.includes(scope)} onChange={() => toggleScope(scope)} className="accent-primary" />
                  {scope}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex gap-2">
            <button type="button" onClick={() => setEditing(null)} disabled={busy} className={buttonClass.secondary}>
              {t('cancel')}
            </button>
            <button type="submit" disabled={busy || form.allowed_scopes.length === 0} className={buttonClass.primary}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {t('save')}
            </button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => open(null)} className={buttonClass.primary}>
          <Plus className="h-4 w-4" />
          {t('new')}
        </button>
      )}

      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
        {clients.length === 0 && <li className="p-4 text-sm text-muted-foreground">{t('empty')}</li>}
        {clients.map((client) => (
          <li key={client.id} className={cn('space-y-1 p-4', client.disabledAt && 'opacity-60')}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">
                {client.name}
                {client.disabledAt && <span className="ml-2 text-xs font-normal text-muted-foreground">{t('disabled')}</span>}
              </p>
              <div className="flex gap-3 text-xs font-semibold">
                <button type="button" onClick={() => open(client)} className="text-primary hover:underline">
                  {t('edit')}
                </button>
                {client.confidential && (
                  <button type="button" onClick={() => rotate(client)} className="text-primary hover:underline">
                    {t('rotate')}
                  </button>
                )}
                <button type="button" onClick={() => setDisabled(client, !client.disabledAt)} className="text-destructive hover:underline">
                  {client.disabledAt ? t('enable') : t('disable')}
                </button>
              </div>
            </div>
            <p className="font-mono text-xs text-muted-foreground">
              {client.clientId} · {client.confidential ? `${client.secretPrefix ?? ''}••••` : t('public')}
            </p>
            <p className="break-all font-mono text-xs text-muted-foreground">{client.redirectUris.join(' ')}</p>
            <p className="text-xs text-muted-foreground">
              {client.allowedScopes.join(', ')} · {dates.format(new Date(client.createdAt))}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
