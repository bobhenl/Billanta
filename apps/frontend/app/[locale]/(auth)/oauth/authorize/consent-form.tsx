'use client';

import { useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { Banner } from '@/components/banner';
import { useTranslations } from 'next-intl';
import { toast } from '@/components/toaster';
import { buttonClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';
import { decideAuthorization, type AuthorizeParams } from './actions';

const SCOPE_KEYS: Record<string, string> = { read: 'read', write: 'write', 'invoices:issue_orders': 'issueOrders' };

/** Company picker, what the app gets in plain words, and Allow / Deny. */
export function ConsentForm({
  params,
  appName,
  scopes,
  dynamic,
  redirectTarget,
  companies
}: {
  params: AuthorizeParams;
  appName: string;
  scopes: string[];
  dynamic: boolean;
  redirectTarget: string;
  companies: { id: string; name: string }[];
}) {
  const t = useTranslations('oauthConsent');
  const [tenantId, setTenantId] = useState(companies[0]?.id ?? '');
  const [busy, setBusy] = useState<'allow' | 'deny' | null>(null);

  async function decide(decision: 'allow' | 'deny') {
    setBusy(decision);
    const result = await decideAuthorization(params, tenantId, decision);
    if (!result.ok) {
      setBusy(null);
      toast({ text: result.error === 'owner_or_admin_required' ? t('notManager') : t('errors.unknown'), tone: 'err' });
      return;
    }
    // Leaving for the app: keep the buttons disabled until the page goes.
    window.location.assign(result.redirect);
  }

  return (
    <div className="mt-5 space-y-5">
      {/* Anyone can register a client under any name, so say where the browser really goes. */}
      {dynamic && (
        <Banner tone="warn">
          <strong className="block">{t('dynamicTitle')}</strong>
          {t('dynamicWarning', { app: appName, target: redirectTarget })}
        </Banner>
      )}
      {companies.length > 1 ? (
        <fieldset>
          <legend className="text-sm font-semibold">{t('company')}</legend>
          <div className="mt-2 space-y-1.5">
            {companies.map((c) => (
              <label key={c.id} className={cn('flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm', tenantId === c.id ? 'border-primary bg-primary/5' : 'border-border')}>
                <input type="radio" name="company" value={c.id} checked={tenantId === c.id} onChange={() => setTenantId(c.id)} className="accent-primary" />
                {c.name}
              </label>
            ))}
          </div>
        </fieldset>
      ) : (
        <p className="text-sm">{t('forCompany', { company: companies[0]?.name ?? '' })}</p>
      )}

      <div className="rounded-lg border border-border bg-muted/30 p-4">
        <h2 className="text-sm font-semibold">{t('willBeAble', { app: appName })}</h2>
        <ul className="mt-2 space-y-1.5 text-sm">
          {scopes.map((scope) => (
            <li key={scope} className="flex gap-2">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <span>{dynamic && (scope === 'read' || scope === 'write') ? t(`assistantScopes.${scope}`) : t(`scopes.${SCOPE_KEYS[scope] ?? 'read'}`)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">{dynamic ? t('assistantNever') : t('never')}</p>
      </div>

      <p className="text-xs text-muted-foreground">{t('revokeHint')}</p>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={() => decide('deny')} disabled={busy !== null} className={buttonClass.secondary}>
          {busy === 'deny' && <Loader2 className="h-4 w-4 animate-spin" />}
          {t('deny')}
        </button>
        <button type="button" onClick={() => decide('allow')} disabled={busy !== null} className={buttonClass.primary}>
          {busy === 'allow' && <Loader2 className="h-4 w-4 animate-spin" />}
          {t('allow')}
        </button>
      </div>
    </div>
  );
}
