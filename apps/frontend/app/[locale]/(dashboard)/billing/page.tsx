import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { auth } from '@/auth';
import { Link, redirect } from '@/i18n/navigation';
import { Banner } from '@/components/banner';
import { InfoHint } from '@/components/info-hint';
import { backendMessage } from '@/lib/action-error';
import { apiFetch, NotSignedInError } from '@/lib/api-client';
import { CARD_TRIAL_DAYS, type PaidPlanKey } from '@/lib/plan';
import { isPackKey, isRecurringAddonKey } from '@/lib/plans';
import { canManage, fetchMyRole } from '@/lib/tenant';
import { AddonsPanel, type AddonsStatus } from './addons-panel';
import { BillingPanel, type BillingStatus } from './billing-panel';
import { PromoCodeCard, type PromoRedemption } from './promo-code-card';
import { settingsGate } from '@/components/settings-gate';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('billing');
  return { title: t('title') };
}

/**
 * The company's plan: trial countdown, Stripe subscription (card, wallets,
 * SEPA) or a year paid by bank transfer against a proforma. Price, period,
 * renewal and how to cancel sit next to the buttons (EU/CZ pre-contract
 * information, California ARL), and cancelling is one step in the portal.
 */
/**
 * Back from the setup Checkout: the backend reads the saved card and extends
 * the trial. Safe to repeat on a reload (it answers ok once extended).
 */
async function confirmTrialCard(sessionId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await apiFetch('/api/v1/billing/subscription/trial-card/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId })
    });
    return { ok: true };
  } catch (error) {
    if (error instanceof NotSignedInError) throw error;
    return { ok: false, error: backendMessage(error) };
  }
}

/**
 * Three or four lines per plan that set it apart from the one below, taken
 * from the pricing page's feature list (pricing.plans.<plan>.features), so
 * the two never disagree. Country-specific lines (VAT returns, the partner
 * split) are left out: the full table is one link away.
 */
const HIGHLIGHTS: Record<PaidPlanKey, string[]> = {
  start: ['unlimited', 'bankPaypal', 'ai30', 'accountantFree'],
  plus: ['users3', 'cards', 'ai150', 'api10k'],
  business: ['users10', 'ai500', 'api50k', 'priority']
};

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ checkout?: string; trial_card?: string; pack?: string; addon?: string }> }) {
  const gate = await settingsGate('billing');
  if (gate) return gate;
  const locale = await getLocale();
  const t = await getTranslations('billing');
  const tPlans = await getTranslations('pricing.plans');
  const highlights = Object.fromEntries(
    Object.entries(HIGHLIGHTS).map(([plan, lines]) => [plan, lines.map((line) => tPlans(`${plan}.features.${line}` as 'start.features.unlimited'))])
  ) as Record<PaidPlanKey, string[]>;
  const { checkout, trial_card: trialCardSession, pack, addon } = await searchParams;
  // A "Buy pack" link names the pack; the Checkout comes back with pack=success|canceled.
  const focus = isPackKey(pack) ? pack : isRecurringAddonKey(addon) ? addon : null;

  let status: BillingStatus;
  let role: string | null;
  let promo: { redemption: PromoRedemption | null } | null;
  let addons: AddonsStatus | null;
  // A demo company can't redeem a code, so it doesn't get the card at all.
  const isDemo = Boolean((await auth().catch(() => null))?.isDemo);
  let trialCard: Awaited<ReturnType<typeof confirmTrialCard>> | null = null;
  try {
    // Before the status, so the page already shows the longer trial.
    if (trialCardSession) trialCard = await confirmTrialCard(trialCardSession);
    [status, role, promo, addons] = await Promise.all([
      apiFetch<BillingStatus>('/api/v1/billing/subscription'),
      fetchMyRole(),
      // The promo card is optional: the page still works without it.
      isDemo ? null : apiFetch<{ redemption: PromoRedemption | null }>('/api/v1/billing/promo-code').catch(() => null),
      // Optional as well: an older backend has no add-ons yet.
      apiFetch<AddonsStatus>('/api/v1/billing/addons').catch(() => null)
    ]);
  } catch (error) {
    if (error instanceof NotSignedInError) redirect({ href: '/login', locale });
    return <Banner tone="err" title={t('loadError')} className="mt-6" />;
  }

  return (
    <div className="mx-auto max-w-5xl">
      <InfoHint hint={t('description')}>
        <h1 className="text-2xl font-extrabold tracking-tight">{t('title')}</h1>
      </InfoHint>
      {checkout === 'success' && <Banner tone="ok" title={t('checkoutSuccess')} className="mt-4" />}
      {checkout === 'canceled' && <Banner tone="info" title={t('checkoutCanceled')} className="mt-4" />}
      {pack === 'success' && <Banner tone="ok" title={t('addons.packSuccess')} className="mt-4" />}
      {pack === 'canceled' && <Banner tone="info" title={t('addons.packCanceled')} className="mt-4" />}
      {/* Paid plans and add-ons are sold to businesses; say what is missing before a purchase fails. */}
      {status.buyer && status.buyer !== 'ok' && status.buyer !== 'needs_vies' && (
        <Banner tone="info" title={t.has(`buyer.${status.buyer}`) ? t(`buyer.${status.buyer}`) : t('buyer.business_ico_required')} className="mt-4">
          <Link href="/settings/company" className="font-medium underline underline-offset-2 hover:no-underline">
            {t('buyer.link')}
          </Link>
        </Banner>
      )}
      {trialCard?.ok && <Banner tone="ok" title={t('trialCard.extended', { days: CARD_TRIAL_DAYS })} className="mt-4" />}
      {trialCard && !trialCard.ok && (
        <Banner tone="err" title={t.has(`trialCard.errors.${trialCard.error}`) ? t(`trialCard.errors.${trialCard.error}`) : t('trialCard.errors.generic')} className="mt-4" />
      )}
      <BillingPanel status={status} locale={locale} readOnly={!canManage(role)} highlights={highlights} />
      {addons && <AddonsPanel status={addons} locale={locale} readOnly={!canManage(role)} focus={focus} />}
      {promo && <PromoCodeCard redemption={promo.redemption} readOnly={!canManage(role)} />}
    </div>
  );
}
