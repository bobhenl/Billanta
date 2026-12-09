'use client';

import { useState, useTransition } from 'react';
import { ExternalLink, Loader2, RefreshCw, Store, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Banner } from '@/components/banner';
import { toast } from '@/components/toaster';
import { Link } from '@/i18n/navigation';
import { formatDate } from '@/lib/invoice-ui';
import { buttonClass, inputClass } from '@/lib/ui-classes';
import { marketplaceOrder } from '@/lib/integration-catalog';
import { cn } from '@/lib/utils';
import { connectWithKeys, disconnect, listOrders, startAllegro, syncNow, updateConnection } from './actions';
import {
  EMAG_REGIONS,
  KAUFLAND_STOREFRONTS,
  MARKETPLACE_IDS,
  MARKETPLACE_NAMES,
  type MarketplaceConnection,
  type MarketplaceId,
  type MarketplaceOrderRow,
  type MarketplacesOverview
} from './types';

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

const STATUS_TONE: Record<MarketplaceConnection['status'], string> = {
  active: 'bg-success/10 text-success',
  pending: 'bg-secondary text-muted-foreground',
  error: 'bg-destructive/10 text-destructive'
};

function formatDateTime(value: string | null, locale: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return isNaN(date.getTime()) ? null : new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

/**
 * Settings → Marketplaces: connect Allegro (OAuth), Kaufland or eMAG (API
 * keys), then per connection its status, last sync and error, sync now,
 * OSS, auto-issue with its daily cap, and the last orders it saw. Orders
 * become drafts unless an owner or admin turned auto-issue on.
 */
export function MarketplacesManager({ initial, country, canEdit }: { initial: MarketplacesOverview; country: string; canEdit: boolean }) {
  const t = useTranslations('settings.marketplaces');
  const [connections, setConnections] = useState(initial.connections.filter((c) => c.status !== 'pending'));
  const [pending, start] = useTransition();
  // A server with only the Allegro sandbox app (development) still offers Allegro, sandbox only.
  // The company's own market first: eMAG for a Romanian shop, Kaufland for a German one.
  const offered = marketplaceOrder(MARKETPLACE_IDS.filter((id) => initial.available[id] || (id === 'allegro' && initial.available.allegroSandbox)), country);

  const errorText = (code: string) => (t.has(`errors.${code}`) ? t(`errors.${code}`) : t('errors.generic'));
  const run = <T,>(action: () => Promise<Result<T>>, done: (data: T) => void) =>
    start(async () => {
      const result = await action();
      if (result.ok) done(result.data);
      else toast({ text: errorText(result.error), tone: 'err' });
    });

  const replace = (next: MarketplaceConnection) => setConnections((list) => list.map((c) => (c.id === next.id ? next : c)));

  return (
    <div className="mt-6 space-y-8">
      <Banner tone="info">{t('draftsNote')}</Banner>

      <section>
        <h2 className="text-sm font-bold">{t('connectionsTitle')}</h2>
        {connections.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{t('noConnections')}</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {connections.map((c) => (
              <ConnectionCard
                key={c.id}
                connection={c}
                canEdit={canEdit}
                busy={pending}
                onUpdate={(patch, message) =>
                  run(
                    () => updateConnection(c.id, patch),
                    (data) => {
                      replace(data);
                      toast(message ?? t('saved'));
                    }
                  )
                }
                onSync={() =>
                  run(
                    () => syncNow(c.id),
                    (data) => {
                      replace(data.connection);
                      toast(data.connection.lastError ? { text: errorText(data.connection.lastError), tone: 'err' } : t('syncDone', { drafted: data.drafted, issued: data.issued, failed: data.failed, uploaded: data.uploaded }));
                    }
                  )
                }
                onDisconnect={() => {
                  if (!window.confirm(t('confirmDisconnect'))) return;
                  run(
                    () => disconnect(c.id),
                    () => {
                      setConnections((list) => list.filter((x) => x.id !== c.id));
                      toast(t('disconnected'));
                    }
                  );
                }}
                errorText={errorText}
              />
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="text-sm font-bold">{t('connectTitle')}</h2>
        {offered.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{t('noneOffered')}</p>
        ) : !canEdit ? (
          <p className="mt-2 text-sm text-muted-foreground">{t('managersOnly')}</p>
        ) : (
          <div className="mt-3 space-y-3">
            {offered.map((id) => (
              <ConnectForm
                key={id}
                marketplace={id}
                allegroLive={initial.available.allegro}
                allegroSandbox={initial.available.allegroSandbox}
                emagIp={initial.emagEgressIp}
                busy={pending}
                onAllegro={(input) =>
                  run(
                    () => startAllegro(input),
                    (data) => {
                      window.location.href = data.url;
                    }
                  )
                }
                onKeys={(input, done) =>
                  run(
                    () => connectWithKeys(input),
                    (data) => {
                      setConnections((list) => [...list, data]);
                      done();
                      toast(t('connectedBanner', { marketplace: MARKETPLACE_NAMES[data.marketplace] }));
                    }
                  )
                }
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function ConnectionCard({
  connection: c,
  canEdit,
  busy,
  onUpdate,
  onSync,
  onDisconnect,
  errorText
}: {
  connection: MarketplaceConnection;
  canEdit: boolean;
  busy: boolean;
  onUpdate: (patch: Parameters<typeof updateConnection>[1], message?: string) => void;
  onSync: () => void;
  onDisconnect: () => void;
  errorText: (code: string) => string;
}) {
  const t = useTranslations('settings.marketplaces');
  const locale = useLocale();
  const [cap, setCap] = useState(String(c.autoIssueDailyCap));
  const [orders, setOrders] = useState<MarketplaceOrderRow[] | null>(null);
  const [loadingOrders, startOrders] = useTransition();
  const title = [MARKETPLACE_NAMES[c.marketplace], c.label || c.externalAccountId, c.region?.toUpperCase(), c.sandbox ? t('sandbox') : null].filter(Boolean).join(' · ');

  const toggleOrders = () => {
    if (orders) return setOrders(null);
    startOrders(async () => {
      const result = await listOrders(c.id);
      if (result.ok) setOrders(result.data);
      else toast({ text: errorText(result.error), tone: 'err' });
    });
  };

  const saveCap = () => {
    const n = Math.round(Number(cap));
    if (!Number.isFinite(n) || n < 1 || n > 500) {
      setCap(String(c.autoIssueDailyCap));
      return toast({ text: t('capInvalid'), tone: 'err' });
    }
    if (n !== c.autoIssueDailyCap) onUpdate({ autoIssueDailyCap: n });
  };

  return (
    <li className="rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-bold">
            <Store className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="break-words">{title}</span>
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span className={cn('rounded-full px-2 py-0.5 font-semibold', STATUS_TONE[c.status])}>{t(`status.${c.status}`)}</span>
            {!c.enabled && <span>{t('paused')}</span>}
            <span>{c.lastSyncedAt ? t('lastSync', { date: formatDateTime(c.lastSyncedAt, locale) ?? '' }) : t('neverSynced')}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {c.status === 'active' && (
            <button type="button" className={buttonClass.secondary} onClick={onSync} disabled={busy}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
              {t('syncNow')}
            </button>
          )}
          {canEdit && (
            <button type="button" className={buttonClass.ghost} onClick={onDisconnect} disabled={busy} aria-label={t('disconnect')}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">{t('disconnect')}</span>
            </button>
          )}
        </div>
      </div>

      {c.lastError && (
        <Banner tone={c.status === 'error' ? 'err' : 'warn'} className="mt-3">
          {errorText(c.lastError)}
          {c.status === 'error' && <> {t('reconnectHint')}</>}
        </Banner>
      )}

      <div className="mt-4 space-y-3 text-sm">
        <Toggle
          label={t('enabled')}
          hint={t('enabledHint')}
          checked={c.enabled}
          disabled={!canEdit || busy}
          onChange={(enabled) => onUpdate({ enabled })}
        />
        <Toggle
          label={t('oss')}
          hint={t('ossHint')}
          checked={c.ossEnabled}
          disabled={!canEdit || busy}
          onChange={(ossEnabled) => onUpdate({ ossEnabled })}
        />
        <Toggle
          label={t('autoIssue')}
          hint={t('autoIssueHint')}
          checked={c.autoIssue}
          disabled={!canEdit || busy}
          onChange={(autoIssue) => {
            if (autoIssue && !window.confirm(t('autoIssueConfirm'))) return;
            onUpdate({ autoIssue });
          }}
        />
        {c.autoIssue && (
          <label className="flex flex-wrap items-center gap-2 pl-7">
            <span>{t('dailyCap')}</span>
            <input
              type="number"
              min={1}
              max={500}
              inputMode="numeric"
              className={cn(inputClass, 'w-24')}
              value={cap}
              disabled={!canEdit || busy}
              onChange={(e) => setCap(e.target.value)}
              onBlur={saveCap}
            />
            <span className="text-xs text-muted-foreground">{t('dailyCapHint')}</span>
          </label>
        )}
      </div>

      <button type="button" className={cn(buttonClass.ghost, 'mt-3 -ml-3')} onClick={toggleOrders} disabled={loadingOrders}>
        {loadingOrders && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        {orders ? t('hideOrders') : t('showOrders')}
      </button>
      {orders && (orders.length === 0 ? <p className="text-sm text-muted-foreground">{t('noOrders')}</p> : <OrdersTable orders={orders} />)}
    </li>
  );
}

function OrdersTable({ orders }: { orders: MarketplaceOrderRow[] }) {
  const t = useTranslations('settings.marketplaces');
  const locale = useLocale();
  return (
    <div className="mt-2 overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead className="text-muted-foreground">
          <tr>
            <th className="py-1 pr-3 font-semibold">{t('orders.order')}</th>
            <th className="py-1 pr-3 font-semibold">{t('orders.outcome')}</th>
            <th className="py-1 pr-3 font-semibold">{t('orders.invoice')}</th>
            <th className="py-1 font-semibold">{t('orders.upload')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {orders.map((o) => (
            <tr key={o.id} className="align-top">
              <td className="py-1.5 pr-3">
                <span className="block font-mono">{o.externalOrderId}</span>
                <span className="text-muted-foreground">{formatDate(o.createdAt, locale)}</span>
              </td>
              <td className="py-1.5 pr-3">
                {t(`outcome.${o.outcome}`)}
                {o.autoIssueNote && t.has(`notes.${o.autoIssueNote}`) && <span className="block text-muted-foreground">{t(`notes.${o.autoIssueNote}`)}</span>}
                {o.reviewReasons.length > 0 && (
                  <ul className="mt-0.5 list-disc pl-4 text-muted-foreground">
                    {o.reviewReasons.map((r) => (
                      <li key={r}>{t.has(`reasons.${r}`) ? t(`reasons.${r}`) : r}</li>
                    ))}
                  </ul>
                )}
              </td>
              <td className="py-1.5 pr-3">
                {o.invoiceId ? (
                  <Link href={`/invoices/${o.invoiceId}`} className="inline-flex items-center gap-1 text-primary hover:underline">
                    {o.invoiceNumber ?? t('orders.draft')}
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </Link>
                ) : (
                  '–'
                )}
              </td>
              <td className="py-1.5">{o.uploadStatus === 'not_needed' ? '–' : t(`upload.${o.uploadStatus}`)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Toggle({ label, hint, checked, disabled, onChange }: { label: string; hint: string; checked: boolean; disabled: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className={cn('flex items-start gap-3', disabled && 'opacity-70')}>
      <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[hsl(var(--primary))]" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block font-semibold">{label}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
    </label>
  );
}

function ConnectForm({
  marketplace,
  allegroLive,
  allegroSandbox,
  emagIp,
  busy,
  onAllegro,
  onKeys
}: {
  marketplace: MarketplaceId;
  allegroLive: boolean;
  allegroSandbox: boolean;
  emagIp: string | null;
  busy: boolean;
  onAllegro: (input: { sandbox: boolean; label: string }) => void;
  onKeys: (input: Parameters<typeof connectWithKeys>[0], done: () => void) => void;
}) {
  const t = useTranslations('settings.marketplaces');
  const [label, setLabel] = useState('');
  const [sandbox, setSandbox] = useState(!allegroLive);
  const [region, setRegion] = useState(marketplace === 'emag' ? 'ro' : '');
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (marketplace === 'allegro') return onAllegro({ sandbox, label: label.trim() });
    const credentials: Record<string, string> = marketplace === 'kaufland' ? { clientKey: first.trim(), secretKey: second.trim() } : { username: first.trim(), password: second };
    onKeys({ marketplace, label: label.trim(), region, credentials }, () => {
      setLabel('');
      setFirst('');
      setSecond('');
    });
  };

  return (
    <form onSubmit={submit} className="rounded-xl border border-border bg-card p-4">
      <p className="text-sm font-bold">{MARKETPLACE_NAMES[marketplace]}</p>
      <p className="mt-1 text-xs text-muted-foreground">{t(`intro.${marketplace}`)}</p>
      {marketplace === 'emag' && emagIp && <p className="mt-2 text-xs">{t('emagIp', { ip: emagIp })}</p>}

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="font-semibold">{t('label')}</span>
          <input className={cn(inputClass, 'mt-1')} value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} placeholder={t('labelPlaceholder')} />
        </label>
        {marketplace === 'kaufland' && (
          <label className="block text-sm">
            <span className="font-semibold">{t('storefront')}</span>
            <select className={cn(inputClass, 'mt-1')} value={region} onChange={(e) => setRegion(e.target.value)}>
              <option value="">{t('allStorefronts')}</option>
              {KAUFLAND_STOREFRONTS.map((s) => (
                <option key={s} value={s}>
                  {s.toUpperCase()}
                </option>
              ))}
            </select>
          </label>
        )}
        {marketplace === 'emag' && (
          <label className="block text-sm">
            <span className="font-semibold">{t('emagRegion')}</span>
            <select className={cn(inputClass, 'mt-1')} value={region} onChange={(e) => setRegion(e.target.value)}>
              {EMAG_REGIONS.map((s) => (
                <option key={s} value={s}>
                  {`emag.${s}`}
                </option>
              ))}
            </select>
          </label>
        )}
        {marketplace !== 'allegro' && (
          <>
            <label className="block text-sm">
              <span className="font-semibold">{t(marketplace === 'kaufland' ? 'clientKey' : 'username')}</span>
              <input className={cn(inputClass, 'mt-1')} value={first} required autoComplete="off" onChange={(e) => setFirst(e.target.value)} />
            </label>
            <label className="block text-sm">
              <span className="font-semibold">{t(marketplace === 'kaufland' ? 'secretKey' : 'password')}</span>
              <input className={cn(inputClass, 'mt-1')} type="password" value={second} required autoComplete="new-password" onChange={(e) => setSecond(e.target.value)} />
            </label>
          </>
        )}
      </div>
      {marketplace === 'allegro' && allegroSandbox && allegroLive && (
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4" checked={sandbox} onChange={(e) => setSandbox(e.target.checked)} />
          {t('useSandbox')}
        </label>
      )}
      <button type="submit" className={cn(buttonClass.primary, 'mt-4')} disabled={busy}>
        {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        {t(marketplace === 'allegro' ? 'connectAllegro' : 'connect')}
      </button>
    </form>
  );
}
