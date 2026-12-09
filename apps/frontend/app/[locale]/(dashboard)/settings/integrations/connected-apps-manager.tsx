'use client';

import { type FormEvent, useState } from 'react';
import { Loader2, Plug, Receipt } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { EmptyState } from '@/components/empty-state';
import { useStepUp } from '@/components/step-up';
import { toast } from '@/components/toaster';
import { Link } from '@/i18n/navigation';
import { buttonClass, inputClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';
import { disconnectApp, saveOrderIssuing } from './connected-apps-actions';

export interface ConnectedApp {
  id: string;
  appName: string;
  homepageUrl: string | null;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  appDisabled: boolean;
}

/** `GET /api/v1/platform-connections` → `orderIssuing` (order-issuing-settings.service.ts). */
export interface OrderIssuing {
  enabled: boolean;
  enabledAt: string | null;
  enabledByName: string | null;
  dailyLimit: number;
  maxAmount: number;
  maxAmountIsDefault: boolean;
  defaultMaxAmount: number;
  homeCurrency: 'CZK' | 'EUR';
  issuedToday: number;
}

const SCOPE_KEYS: Record<string, string> = { read: 'read', write: 'write', 'invoices:issue_orders': 'issueOrders' };

export function ConnectedAppsManager({ initialApps, initialIssuing, readOnly }: { initialApps: ConnectedApp[]; initialIssuing: OrderIssuing; readOnly: boolean }) {
  const t = useTranslations('settings.connectedApps');
  const locale = useLocale();
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency: initialIssuing.homeCurrency, maximumFractionDigits: 0 });
  const { withStepUp, stepUpDialog } = useStepUp();

  const [apps, setApps] = useState(initialApps);
  const [removing, setRemoving] = useState<string | null>(null);
  const [issuing, setIssuing] = useState(initialIssuing);
  const [enabled, setEnabled] = useState(initialIssuing.enabled);
  const [dailyLimit, setDailyLimit] = useState(String(initialIssuing.dailyLimit));
  const [maxAmount, setMaxAmount] = useState(initialIssuing.maxAmountIsDefault ? '' : String(initialIssuing.maxAmount));
  const [saving, setSaving] = useState(false);

  async function handleDisconnect(app: ConnectedApp) {
    if (!window.confirm(t('confirmDisconnect', { app: app.appName }))) return;
    setRemoving(app.id);
    const result = await disconnectApp(app.id);
    setRemoving(null);
    if (!result.ok) return toast({ text: t('disconnectFailed'), tone: 'err' });
    setApps((current) => current.filter((a) => a.id !== app.id));
    toast(t('disconnected', { app: app.appName }));
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const limit = Number.parseInt(dailyLimit, 10);
    const max = maxAmount.trim() === '' ? null : Number(maxAmount.replace(',', '.'));
    if (!Number.isFinite(limit) || limit < 1 || (max !== null && !(max > 0))) return toast({ text: t('issuing.invalid'), tone: 'err' });
    setSaving(true);
    const result = await withStepUp(() => saveOrderIssuing({ enabled, daily_limit: limit, max_amount: max }));
    setSaving(false);
    if (!result) return;
    if (!result.ok) {
      const known = ['max_amount_too_high', 'owner_or_admin_required'];
      return toast({ text: known.includes(result.error) ? t(`issuing.errors.${result.error}`) : t('issuing.saveFailed'), tone: 'err' });
    }
    setIssuing(result.data);
    setEnabled(result.data.enabled);
    toast(t('issuing.saved'));
  }

  return (
    <div className="mt-6 space-y-5">
      <section className="rounded-xl border border-border bg-card">
        <h2 className="flex items-center gap-2 border-b border-border px-4 py-3 font-bold sm:px-5">
          <Plug className="h-4 w-4 text-primary" />
          {t('appsTitle')}
        </h2>
        {apps.length === 0 ? (
          <EmptyState framed={false} icon={Plug} title={t('empty')} />
        ) : (
          <ul className="divide-y divide-border">
            {apps.map((app) => (
              <li key={app.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:px-5">
                <div className="min-w-0">
                  <p className="font-semibold">
                    {app.appName}
                    {app.appDisabled && <span className="ml-2 text-xs font-normal text-muted-foreground">{t('appDisabled')}</span>}
                  </p>
                  {app.homepageUrl && <p className="break-all text-xs text-muted-foreground">{app.homepageUrl.replace(/^https?:\/\//, '')}</p>}
                  <ul className="mt-1.5 space-y-0.5 text-xs text-muted-foreground">
                    {app.scopes.map((scope) => (
                      <li key={scope}>• {t(`scopes.${SCOPE_KEYS[scope] ?? 'read'}`)}</li>
                    ))}
                  </ul>
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    {t('connectedAt', { date: dates.format(new Date(app.createdAt)) })} · {app.lastUsedAt ? t('lastUsed', { date: dates.format(new Date(app.lastUsedAt)) }) : t('neverUsed')}
                  </p>
                </div>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => handleDisconnect(app)}
                    disabled={removing === app.id}
                    className="shrink-0 self-start text-xs font-semibold text-destructive hover:underline disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {removing === app.id ? t('disconnecting') : t('disconnect')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <h2 className="flex items-center gap-2 font-bold">
          <Receipt className="h-4 w-4 text-primary" />
          {t('issuing.title')}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('issuing.description')}</p>
        <p className="mt-2 text-sm">
          {issuing.enabled
            ? t('issuing.statusOn', { name: issuing.enabledByName ?? '?', date: issuing.enabledAt ? dates.format(new Date(issuing.enabledAt)) : '' })
            : t('issuing.statusOff')}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">{t('issuing.today', { used: issuing.issuedToday, limit: issuing.dailyLimit })}</p>

        <form onSubmit={handleSave} className="mt-4 space-y-4">
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={enabled} disabled={readOnly} onChange={(e) => setEnabled(e.target.checked)} className="mt-0.5 accent-primary" />
            <span>
              <span className="font-medium">{t('issuing.enable')}</span>
              <span className="block text-xs text-muted-foreground">{t('issuing.enableHint')}</span>
            </span>
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="dailyLimit" className="text-sm font-medium">
                {t('issuing.dailyLimit')}
              </label>
              <input id="dailyLimit" type="number" min={1} max={1000} step={1} inputMode="numeric" required disabled={readOnly} value={dailyLimit} onChange={(e) => setDailyLimit(e.target.value)} className={cn(inputClass, 'mt-1.5')} />
            </div>
            <div>
              <label htmlFor="maxAmount" className="text-sm font-medium">
                {t('issuing.maxAmount', { currency: issuing.homeCurrency })}
              </label>
              <input
                id="maxAmount"
                type="text"
                inputMode="decimal"
                disabled={readOnly}
                placeholder={money.format(issuing.defaultMaxAmount)}
                value={maxAmount}
                onChange={(e) => setMaxAmount(e.target.value)}
                className={cn(inputClass, 'mt-1.5')}
              />
              <p className="mt-1 text-xs text-muted-foreground">{t('issuing.maxAmountHint', { amount: money.format(issuing.defaultMaxAmount) })}</p>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">{t('issuing.overLimit')}</p>
          {!readOnly && (
            <button type="submit" disabled={saving} className={buttonClass.primary}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {t('issuing.save')}
            </button>
          )}
        </form>
      </section>

      <p className="text-sm text-muted-foreground">
        {t('developersHint')}{' '}
        <Link href="/developers" className="font-semibold text-primary hover:underline">
          {t('developersLink')}
        </Link>
      </p>
      {stepUpDialog}
    </div>
  );
}
