/**
 * Small decisions shared by /pricing and the billing page (settings ›
 * plan and payments): what paying yearly saves, and how a recurring
 * add-on can be paid. Pure, so lib/billing-offer.test.ts pins them.
 */

export type PeriodPrices = { monthly: number; yearly: number };

/**
 * The percent a year paid up front saves against paying month by month,
 * over the paid plans in `prices` (free ones skipped). Rounded down, so
 * the badge never promises more than the cheapest saving; `upTo` when the
 * plans save different amounts and the badge shows the best of them.
 */
export function yearlySaving(prices: PeriodPrices[]): { percent: number; upTo: boolean } | null {
  const percents = prices
    .filter((p) => p.monthly > 0 && p.yearly > 0 && p.yearly < p.monthly)
    .map((p) => Math.floor(((p.monthly - p.yearly) / p.monthly) * 100 + 1e-9));
  if (!percents.length) return null;
  const max = Math.max(...percents);
  return { percent: max, upTo: Math.min(...percents) !== max };
}

/** What one plan saves in a year when paid yearly, in the units of `price` (rounded to cents for whole-unit prices). */
export function yearlySavingAmount(price: PeriodPrices): number {
  if (!(price.yearly > 0) || price.yearly >= price.monthly) return 0;
  return Math.round((price.monthly - price.yearly) * 12 * 100) / 100;
}

/**
 * How a recurring add-on can be paid by card, which rides on the plan's
 * card subscription:
 * - `ready`: a running, paid subscription with a price for the add-on;
 * - `trial`: the subscription is still in its trial, more units only after it;
 * - `needs_subscription`: no card subscription yet, the plan comes first;
 * - `not_priced`: no card price for this add-on in the subscription's currency and interval;
 * - `off`: card payments are not switched on at all.
 */
/**
 * The message keys of the payment small print, per kind of company. Bank
 * transfer (koruna proformas, with a surcharge) and the IČO are Czech and
 * Slovak; everyone else gets card-only, country-neutral lines.
 */
export function paymentCopyKeys(legacy: boolean) {
  return legacy
    ? {
        transfer: true,
        pricingNotes: ['trialNote', 'vatNote'],
        pricingAddonNotes: ['addons.notes.packs', 'addons.notes.recurring', 'addons.notes.payment', 'addons.notes.business'],
        billingVat: 'terms.vat',
        addonsBusiness: 'addons.terms.business',
        addonsVat: 'addons.terms.vat'
      }
    : {
        transfer: false,
        pricingNotes: ['trialNotePack', 'vatNotePack'],
        pricingAddonNotes: ['addons.notes.packs', 'addons.notes.recurring', 'addons.notes.paymentCard', 'addons.notes.businessPack'],
        billingVat: 'terms.vatPack',
        addonsBusiness: 'addons.terms.businessPack',
        addonsVat: 'addons.terms.vatPack'
      };
}

export type AddonCardState = 'ready' | 'trial' | 'needs_subscription' | 'not_priced' | 'off';

export function addonCardState(input: {
  cardEnabled: boolean;
  subscription: { status?: string | null } | null;
  priced: boolean;
}): AddonCardState {
  if (!input.cardEnabled) return 'off';
  if (!input.subscription) return 'needs_subscription';
  if (!input.priced) return 'not_priced';
  return input.subscription.status === 'trialing' ? 'trial' : 'ready';
}
