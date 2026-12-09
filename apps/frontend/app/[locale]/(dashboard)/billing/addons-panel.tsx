'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { Building2, CreditCard, Loader2, Minus, PackageOpen, Plus } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { isLegacyCountry } from '@faktur/cz-compliance';
import { buttonClass } from '@/components/modal';
import { toast } from '@/components/toaster';
import { BANK_TRANSFER_SURCHARGE_PERCENT, PACK_KEYS, RECURRING_ADDON_KEYS, type PackKey, type PlanKey, type RecurringAddonKey } from '@/lib/plans';
import { addonCardState, paymentCopyKeys } from '@/lib/billing-offer';
import { cn } from '@/lib/utils';
import { requestAddonTransfer, requestPackTransfer, setCardAddon, startPackCheckout } from './actions';

type Currency = string;
type Amounts = { amountMinor: number; totalMinor: number };
/** Card prices exist for every offered currency (extra ones derived from EUR); transfers are CZK/EUR. */
type AddonPrice = { units: number; plans: PlanKey[]; card: Partial<Record<Currency, number>>; transfer: Record<'CZK' | 'EUR', number> };

/** `GET /api/v1/billing/addons` (AddonsService.status in the backend). Prices in minor units. */
export interface AddonsStatus {
  plan: PlanKey;
  /** The company's registered country; missing on an older backend. */
  country?: string | null;
  prices: { packs: Record<PackKey, AddonPrice>; recurring: Record<RecurringAddonKey, AddonPrice> };
  balances: Partial<Record<PackKey, number>>;
  packs: { id: string; pack: PackKey; units: number; used: number; left: number; source: string; createdAt: string }[];
  addons: { id: string; addon: RecurringAddonKey; quantity: number; source: 'card' | 'transfer'; activeFrom: string; activeUntil: string | null }[];
  /** The same choice as the plan picker; missing on an older backend (CZK and EUR then). */
  currencies?: Currency[];
  defaultCurrency?: Currency;
  currencyLocked?: boolean;
  card: {
    enabled: boolean;
    /** `status`: a trialing subscription takes more units only once it is paid. */
    subscription: { currency: Currency | null; interval: 'month' | 'year' | null; status?: string | null } | null;
    /** Configured Paddle prices (`pack.<k>.<CUR>`, `addon.<k>.<interval>.<CUR>`); null prices everything. */
    priceKeys?: string[] | null;
  };
  bankTransfer:
    | { enabled: true; vatRate: number; packs: Record<PackKey, Amounts>; monthly: Record<RecurringAddonKey, Amounts>; yearly: Record<RecurringAddonKey, Amounts> }
    | { enabled: false };
  buyer: string;
}

type Result = { ok: true; data: { url?: string } } | { ok: false; error: string };

/**
 * Packs (one-off, kept until used up, used after the plan's own allowance)
 * and recurring add-ons. `focus` is the pack or add-on a "Buy pack" link
 * pointed at; it is scrolled to and outlined.
 */
export function AddonsPanel({ status, locale, readOnly, focus }: { status: AddonsStatus; locale: string; readOnly: boolean; focus: string | null }) {
  const t = useTranslations('billing.addons');
  const tErr = useTranslations('billing.errors');
  const tBilling = useTranslations('billing');
  const format = useFormatter();
  const currencies = status.currencies?.length ? status.currencies : ['CZK', 'EUR'];
  const [currency, setCurrency] = useState<Currency>(() => {
    const wanted = status.defaultCurrency ?? (locale === 'cs' ? 'CZK' : 'EUR');
    return currencies.includes(wanted) ? wanted : (currencies[0] ?? 'EUR');
  });
  const keys = status.card.priceKeys ?? null;
  const has = (key: string) => keys === null || keys.includes(key);
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [packQty, setPackQty] = useState<Partial<Record<PackKey, number>>>({});
  const subscription = status.card.subscription;
  // Card add-ons follow the subscription, so they start from what it carries.
  const cardQty = (a: RecurringAddonKey) => status.addons.filter((r) => r.addon === a && r.source === 'card').reduce((n, r) => n + r.quantity, 0);
  const [addonQty, setAddonQty] = useState<Partial<Record<RecurringAddonKey, number>>>({});
  const [months, setMonths] = useState<1 | 12>(1);
  const focusRef = useRef<HTMLLIElement | null>(null);

  useEffect(() => {
    focusRef.current?.scrollIntoView({ block: 'center' });
  }, []);

  const money = (minor: number, cur: string) => format.number(minor / 100, { style: 'currency', currency: cur, minimumFractionDigits: minor % 100 ? 2 : 0 });
  const day = (iso: string) => format.dateTime(new Date(iso), { dateStyle: 'medium' });
  const transfer = status.bankTransfer.enabled ? status.bankTransfer : null;
  // Proformas are in CZK only, as for plans.
  const transferOk = Boolean(transfer) && currency === 'CZK';
  // The buyer terms name the IČO only to Czech and Slovak companies (an older backend sends no country).
  const copyKeys = paymentCopyKeys(status.country == null || isLegacyCountry(status.country));

  const act = (id: string, fn: () => Promise<Result>, done?: string) => {
    setBusy(id);
    startTransition(async () => {
      const r = await fn();
      if (!r.ok) {
        setBusy(null);
        toast({ text: tErr.has(r.error) ? tErr(r.error) : tErr('generic'), tone: 'err' });
        return;
      }
      if (r.data.url) {
        window.location.assign(r.data.url);
        return;
      }
      setBusy(null);
      if (done) toast({ text: done, tone: 'ok' });
    });
  };

  const packs = PACK_KEYS.filter((k) => status.prices.packs[k].plans.includes(status.plan) || (status.balances[k] ?? 0) > 0);
  const recurring = RECURRING_ADDON_KEYS.filter((k) => status.prices.recurring[k].plans.includes(status.plan) || status.addons.some((r) => r.addon === k));
  const spinner = (id: string, Icon: typeof CreditCard) =>
    busy === id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Icon className="h-4 w-4" aria-hidden="true" />;

  return (
    <section id="addons" className="scroll-mt-20 rounded-xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-bold">{t('title')}</h2>
        {currencies.length > 2 ? (
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            aria-label={t('currency')}
            className="rounded-full border border-border bg-background px-3 py-1 text-sm font-semibold"
          >
            {currencies.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        ) : currencies.length > 1 ? (
          <div role="radiogroup" aria-label={t('currency')} className="inline-flex rounded-full border border-border p-0.5 text-sm">
            {currencies.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={currency === c}
                onClick={() => setCurrency(c)}
                className={cn('rounded-full px-3 py-1 font-semibold', currency === c ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}
              >
                {c}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{t('description')}</p>

      {packs.length > 0 && (
        <>
          <h3 className="mt-5 text-sm font-semibold">{t('packsTitle')}</h3>
          <ul className="mt-2 grid gap-3 sm:grid-cols-2">
            {packs.map((k) => {
              const price = status.prices.packs[k];
              const qty = packQty[k] ?? 1;
              const left = status.balances[k] ?? 0;
              const buyable = price.plans.includes(status.plan);
              const unit = price.card[currency];
              const cardOk = status.card.enabled && unit !== undefined && has(`pack.${k}.${currency}`);
              return (
                <li
                  key={k}
                  ref={focus === k ? focusRef : undefined}
                  className={cn('flex flex-col rounded-lg border p-3', focus === k ? 'border-primary ring-2 ring-primary/30' : 'border-border')}
                >
                  <p className="font-semibold">{t(`packs.${k}.name`)}</p>
                  <p className="text-xs text-muted-foreground">{t(`packs.${k}.body`)}</p>
                  {unit !== undefined && <p className="mt-2 text-lg font-extrabold">{money(unit, currency)}</p>}
                  {left > 0 && <p className="text-xs font-semibold text-success">{t('left', { left })}</p>}
                  {buyable && !readOnly && (cardOk || transferOk) && (
                    <div className="mt-3 flex flex-col gap-2">
                      <Stepper value={qty} min={1} max={20} onChange={(n) => setPackQty({ ...packQty, [k]: n })} label={t('quantity')} less={t('less')} more={t('more')} />
                      {cardOk && unit !== undefined && (
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => act(`pack-card-${k}`, () => startPackCheckout(k, qty, currency))}
                          className={buttonClass.secondary}
                        >
                          {spinner(`pack-card-${k}`, CreditCard)}
                          {t('payCard', { total: money(unit * qty, currency) })}
                        </button>
                      )}
                      {transferOk && transfer && (
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => act(`pack-bank-${k}`, () => requestPackTransfer(k, qty), t('transferCreated'))}
                          className={buttonClass.ghost}
                        >
                          {spinner(`pack-bank-${k}`, Building2)}
                          {t('payTransfer', { total: money(transfer.packs[k].totalMinor * qty, 'CZK') })}
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      {recurring.length > 0 && (
        <>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">{t('recurringTitle')}</h3>
            {transferOk && (
              <div role="radiogroup" className="inline-flex rounded-full border border-border p-0.5 text-xs">
                {([1, 12] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={months === m}
                    onClick={() => setMonths(m)}
                    className={cn('rounded-full px-2.5 py-1 font-semibold', months === m ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}
                  >
                    {t('transferMonths', { n: m })}
                  </button>
                ))}
              </div>
            )}
          </div>
          <ul className="mt-2 grid gap-3 sm:grid-cols-2">
            {recurring.map((k) => {
              const price = status.prices.recurring[k];
              const onCard = cardQty(k);
              const qty = addonQty[k] ?? (onCard || 1);
              const counts = price.plans.includes(status.plan);
              const rows = status.addons.filter((r) => r.addon === k);
              // A card add-on joins the subscription, so it is charged in the subscription's currency and interval.
              const subCurrency = subscription?.currency ?? currency;
              const yearly = subscription?.interval === 'year';
              const subUnit = price.card[subCurrency];
              const shownUnit = price.card[currency];
              const cardPriced = subUnit !== undefined && has(`addon.${k}.${yearly ? 'year' : 'month'}.${subCurrency}`);
              const cardState = addonCardState({ cardEnabled: status.card.enabled, subscription, priced: cardPriced });
              // A trialing subscription may drop units, but takes more only once it is paid.
              const cardGo = (cardState === 'ready' || (cardState === 'trial' && qty < onCard)) && (counts || onCard > 0) && qty !== onCard;
              // Card is the way to pay for an add-on; when it cannot be used yet, say why instead of hiding it.
              const cardWhy =
                counts && qty > 0 && !cardGo && cardState !== 'ready' && cardState !== 'off'
                  ? cardState === 'trial'
                    ? t('cardTrial')
                    : cardState === 'not_priced'
                      ? t('cardNotPriced', { currency: subCurrency })
                      : t('cardNeedsPlan')
                  : null;
              return (
                <li
                  key={k}
                  ref={focus === k ? focusRef : undefined}
                  className={cn('flex flex-col rounded-lg border p-3', focus === k ? 'border-primary ring-2 ring-primary/30' : 'border-border')}
                >
                  <p className="font-semibold">{t(`recurring.${k}.name`)}</p>
                  <p className="text-xs text-muted-foreground">{t(`recurring.${k}.body`)}</p>
                  {shownUnit !== undefined && (
                    <p className="mt-2 text-lg font-extrabold">
                      {money(shownUnit, currency)}
                      <span className="text-sm font-normal text-muted-foreground"> {t('perMonth')}</span>
                    </p>
                  )}
                  {rows.map((r) => (
                    <p key={r.id} className="text-xs text-muted-foreground">
                      {r.source === 'card'
                        ? t('activeCard', { n: r.quantity })
                        : r.activeUntil && t('activeTransfer', { n: r.quantity, date: day(r.activeUntil) })}
                    </p>
                  ))}
                  {!counts && rows.length > 0 && <p className="text-xs font-semibold text-warning">{t('paused')}</p>}
                  {!readOnly && (
                    <div className="mt-3 flex flex-col gap-2">
                      {(counts || onCard > 0) && (
                        <Stepper value={qty} min={0} max={50} onChange={(n) => setAddonQty({ ...addonQty, [k]: n })} label={t('quantity')} less={t('less')} more={t('more')} />
                      )}
                      {cardGo && (
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => act(`addon-card-${k}`, () => setCardAddon(k, qty), qty === 0 ? t('removed') : t('updated'))}
                          className={qty === 0 ? buttonClass.danger : buttonClass.secondary}
                        >
                          {spinner(`addon-card-${k}`, CreditCard)}
                          {qty === 0
                            ? t('removeCard')
                            : t(yearly ? 'setCardYearly' : 'setCardMonthly', {
                                n: qty,
                                total: money((subUnit ?? 0) * qty * (yearly ? 12 : 1), subCurrency)
                              })}
                        </button>
                      )}
                      {cardWhy && (
                        <p className="flex items-start gap-1.5 rounded-lg bg-muted/50 px-2.5 py-2 text-xs text-muted-foreground">
                          <CreditCard className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            {cardWhy}
                            {cardState === 'needs_subscription' && (
                              <>
                                {' '}
                                <a href="#plans" className="font-semibold text-primary hover:underline">
                                  {t('cardPickPlan')}
                                </a>
                              </>
                            )}
                          </span>
                        </p>
                      )}
                      {counts && transferOk && transfer && qty > 0 && (
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => act(`addon-bank-${k}`, () => requestAddonTransfer(k, qty, months), t('transferCreated'))}
                          className={buttonClass.ghost}
                        >
                          {spinner(`addon-bank-${k}`, Building2)}
                          {t('payTransferAddon', {
                            n: qty,
                            months,
                            total: money((months === 12 ? transfer.yearly : transfer.monthly)[k].totalMinor * qty, 'CZK')
                          })}
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      <ul className="mt-4 list-disc space-y-1 pl-4 text-xs text-muted-foreground marker:text-border">
        <li>{t('terms.packs')}</li>
        <li>{subscription ? t('terms.cardAddons') : status.card.enabled ? t('terms.cardNeedsSubscription') : t('terms.cardUnavailable')}</li>
        {transfer && <li>{currency === 'CZK' ? t('terms.transfer', { percent: BANK_TRANSFER_SURCHARGE_PERCENT }) : t('terms.transferCzkOnly')}</li>}
        <li>{tBilling(copyKeys.addonsBusiness)}</li>
        <li>{tBilling(copyKeys.addonsVat)}</li>
      </ul>

      {status.packs.length > 0 && (
        <div className="mt-5 border-t border-border pt-4">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold">
            <PackageOpen className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            {t('heldTitle')}
          </h3>
          <ul className="mt-2 flex flex-col gap-1 text-sm">
            {status.packs.map((p) => (
              <li key={p.id} className="flex flex-wrap justify-between gap-2">
                <span>{t(`packs.${p.pack}.name`)}</span>
                <span className="text-muted-foreground">{t('heldLeft', { left: p.left, units: p.units, date: day(p.createdAt) })}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function Stepper({ value, min, max, onChange, label, less, more }: { value: number; min: number; max: number; onChange: (n: number) => void; label: string; less: string; more: string }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <div className="inline-flex items-center rounded-lg border border-border">
        <button type="button" aria-label={less} disabled={value <= min} onClick={() => onChange(value - 1)} className="p-1.5 disabled:opacity-40">
          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <span className="min-w-8 text-center font-semibold tabular-nums" aria-live="polite">
          {value}
        </span>
        <button type="button" aria-label={more} disabled={value >= max} onClick={() => onChange(value + 1)} className="p-1.5 disabled:opacity-40">
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
