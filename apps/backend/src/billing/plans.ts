/**
 * The plan ladder as the backend needs it: order, prices for checkout and
 * proformas, and which feature needs which plan. Prices mirror
 * apps/frontend/lib/plans.ts (per month without VAT; `yearly` is the
 * per-month price when the whole year is paid up front).
 */
export const PLAN_KEYS = ["free", "start", "plus", "business"] as const;
export type PlanKey = (typeof PLAN_KEYS)[number];
export type PaidPlan = Exclude<PlanKey, "free">;
export const PAID_PLANS: readonly PaidPlan[] = ["start", "plus", "business"];

export type PlanCurrency = "CZK" | "EUR";
export type BillingInterval = "month" | "year";

/**
 * The welcome trial a new company gets, no card: Plus, the plan most
 * companies end up on, rather than Business, so the drop to Free afterwards
 * is smaller and the upgrade it asks for is the one people buy. Who gets it
 * is in welcome-trial.ts. These two are the only place the trial is
 * defined: `grant_welcome_trial` (rls-policies.sql) and
 * apps/frontend/lib/plan.ts carry copies that
 * plans.spec.ts keeps in step. TRIAL_DAYS in the env can still shorten or
 * switch it off per deployment.
 */
export const TRIAL_PLAN: PaidPlan = "plus";
export const DEFAULT_TRIAL_DAYS = 7;

/**
 * Total trial length once the owner saves a card (setup only, nothing
 * charged), counted from the trial's start. Needs TRIAL_CARD_EXTENSION=1 and
 * Stripe; see WelcomeTrialService.extendWithCard. The frontend copy is
 * checked by plans.spec.ts too.
 */
export const CARD_TRIAL_DAYS = 30;

/** The card extension is offered only when switched on and Stripe is set up. */
export function cardTrialEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.TRIAL_CARD_EXTENSION === "1" && Boolean(env.STRIPE_SECRET_KEY);
}

/** TRIAL_DAYS from env (0 turns the trial off), clamped like grant_welcome_trial does. */
export function trialDays(raw: string | undefined = process.env.TRIAL_DAYS): number {
  if (raw === undefined || raw.trim() === "") return DEFAULT_TRIAL_DAYS;
  const n = Number(raw);
  return Number.isInteger(n) ? Math.min(Math.max(n, 0), 90) : DEFAULT_TRIAL_DAYS;
}

/** Prices in minor units (haléře / cents) so nothing is rounded twice. */
export const PLAN_PRICES_MINOR: Record<PaidPlan, Record<PlanCurrency, { monthly: number; yearly: number }>> = {
  start: { CZK: { monthly: 14900, yearly: 11900 }, EUR: { monthly: 599, yearly: 499 } },
  plus: { CZK: { monthly: 28900, yearly: 23900 }, EUR: { monthly: 1199, yearly: 999 } },
  business: { CZK: { monthly: 57900, yearly: 47900 }, EUR: { monthly: 2399, yearly: 1999 } },
};

/**
 * The prices above are what a card subscription costs (Stripe, renews by
 * itself). A period paid by bank transfer costs this much more, because each
 * renewal is a proforma, a reminder and a payment someone pairs by hand.
 * Change it here only; apps/frontend/lib/plans.ts mirrors it (a spec checks).
 */
export const BANK_TRANSFER_SURCHARGE_PERCENT = 10;

export type PaymentMethod = "card" | "transfer";

/**
 * A per-month card price with the transfer surcharge, rounded up to a whole
 * koruna (CZK) or cent (EUR), so the price list shows 164 Kč, not 163,90 Kč.
 */
export function transferPriceMinor(cardMinor: number, currency: PlanCurrency): number {
  const step = currency === "CZK" ? 100 : 1;
  return Math.ceil((cardMinor * (100 + BANK_TRANSFER_SURCHARGE_PERCENT)) / (100 * step)) * step;
}

/** Per-month prices for a period paid by bank transfer, same shape as PLAN_PRICES_MINOR. */
export function transferPricesMinor(): Record<PaidPlan, Record<PlanCurrency, { monthly: number; yearly: number }>> {
  const out = {} as Record<PaidPlan, Record<PlanCurrency, { monthly: number; yearly: number }>>;
  for (const plan of PAID_PLANS) {
    const row = {} as Record<PlanCurrency, { monthly: number; yearly: number }>;
    for (const currency of ["CZK", "EUR"] as const) {
      const p = PLAN_PRICES_MINOR[plan][currency];
      row[currency] = { monthly: transferPriceMinor(p.monthly, currency), yearly: transferPriceMinor(p.yearly, currency) };
    }
    out[plan] = row;
  }
  return out;
}

/** What one billing period costs: a month, or twelve months at the yearly rate. */
export function periodPriceMinor(plan: PaidPlan, currency: PlanCurrency, interval: BillingInterval, method: PaymentMethod = "card"): number {
  const card = PLAN_PRICES_MINOR[plan][currency];
  const perMonth = interval === "year" ? card.yearly : card.monthly;
  const price = method === "transfer" ? transferPriceMinor(perMonth, currency) : perMonth;
  return interval === "year" ? price * 12 : price;
}

export function isPaidPlan(value: unknown): value is PaidPlan {
  return typeof value === "string" && (PAID_PLANS as readonly string[]).includes(value);
}

export function planRank(plan: PlanKey): number {
  return PLAN_KEYS.indexOf(plan);
}

/**
 * Features that stop being writable below their plan (the pricing page's
 * comparison table). Existing data stays readable and deletable; only
 * creating or switching on more is refused.
 */
export const FEATURE_MIN_PLAN = {
  bank_sync: "start",
  paypal_sync: "start",
  stripe_sync: "start",
  /** Allegro, Kaufland and eMAG orders turned into invoices (src/marketplaces). */
  marketplace_sync: "start",
  api_keys: "start",
  card_payments: "plus",
  /** Pohoda and Money S3 XML. */
  accounting_export: "start",
  /** Downloads of the income-tax basis and the annual filings (the on-screen figures stay open). */
  income_tax_export: "start",
  /** CZ and SK VAT return, control statement and EC sales list files. */
  vat_filings: "plus",
  client_portal: "start",
  auto_reminders: "start",
  webhooks: "start",
  confidential_mode: "plus",
} as const satisfies Record<string, PaidPlan>;
export type PlanFeature = keyof typeof FEATURE_MIN_PLAN;

/**
 * What a plan below a feature's minimum may still use of it, so people see
 * the value before they pay: `per: "month"` resets every calendar month,
 * `per: "ever"` is once for the company's whole life.
 */
export const FEATURE_TASTE: Partial<Record<PlanFeature, { uses: number; per: "month" | "ever" }>> = {
  accounting_export: { uses: 1, per: "month" },
  vat_filings: { uses: 1, per: "ever" },
};

/**
 * People in the team per plan, the owner included (the pricing page's
 * "3 uživatelé + účetní"). Accountants have their own small allowance so a
 * company can bring its accounting firm, but can't pass the whole team off
 * as accountants. Members over the limit after a downgrade stay; only new
 * invitations are refused.
 */
export const PLAN_SEATS: Record<PlanKey, number> = { free: 1, start: 1, plus: 3, business: 10 };
export const ACCOUNTANT_SEATS = 2;

/** People the "Po zdanění" report splits income between. */
export const PLAN_PARTNERS: Record<PlanKey, number> = { free: 1, start: 2, plus: 3, business: 10 };

/** The cheapest plan that allows `n` of something, or null when none does. */
export function planFor(limits: Record<PlanKey, number>, n: number): PaidPlan | null {
  return PAID_PLANS.find((p) => limits[p] >= n) ?? null;
}

/** Free keeps two recurring templates; more need a paid plan. */
export const FREE_RECURRING_TEMPLATES = 2;

/**
 * Monthly allowances per plan; null means no limit. Only companies with
 * `plan_enforced` are held to them (plan-access.ts). The pricing page reads
 * a copy in apps/frontend/lib/plans.ts (PLAN_LIMITS); plans.spec.ts keeps
 * the two equal.
 */
export const PLAN_LIMITS = {
  /** Documents issued (drafts don't count). */
  documents: { free: 10, start: null, plus: null, business: null },
  /** One credit = one AI suggestion or one read receipt on Billanta's key. */
  ai_credits: { free: 5, start: 30, plus: 150, business: 500 },
  /** Public-API requests made with an API key. */
  api_requests: { free: 0, start: 1000, plus: 10000, business: 50000 },
} as const satisfies Record<string, Record<PlanKey, number | null>>;
export type LimitedResource = keyof typeof PLAN_LIMITS;

/** The cheapest plan whose limit for `resource` is above `current`'s (null when none is). */
export function upgradeFor(resource: LimitedResource, current: PlanKey): PaidPlan | null {
  const now = PLAN_LIMITS[resource][current];
  if (now === null) return null;
  for (const plan of PAID_PLANS) {
    if (planRank(plan) <= planRank(current)) continue;
    const next = PLAN_LIMITS[resource][plan];
    if (next === null || next > now) return plan;
  }
  return null;
}

/**
 * Pay-as-you-go add-ons next to the plans. Every add-on price is here and
 * nowhere else in the backend; apps/frontend/lib/plans.ts mirrors PACKS and
 * RECURRING_ADDONS for the pricing page and plans.spec.ts keeps them equal.
 * Card prices without VAT in minor units; bank transfer adds
 * BANK_TRANSFER_SURCHARGE_PERCENT as it does for plans.
 *
 * A pack is bought once and kept until used up. It is drawn on only after
 * the plan's own allowance for the month (or the taste) is gone, oldest pack
 * first (usage.repository.ts). `plans` says on which plans it can be bought;
 * one bought earlier stays usable after a plan change, because it was paid.
 * The keys are the resource or feature the pack tops up.
 */
export const PACKS = {
  /** Issued documents on Free, for a busy month without moving to Start. */
  documents: { units: 10, price: { CZK: 4900, EUR: 200 }, plans: ["free"] },
  ai_credits: { units: 50, price: { CZK: 9900, EUR: 400 }, plans: ["free", "start", "plus", "business"] },
  api_requests: { units: 10000, price: { CZK: 4900, EUR: 200 }, plans: ["start", "plus", "business"] },
  /** One more VAT filing download (CZ return + control statement + summary, or the SK set) after the trial one. */
  vat_filings: { units: 1, price: { CZK: 4900, EUR: 200 }, plans: ["free", "start"] },
  /** One more accountant export (CSV, Pohoda, Money S3) on Free after the monthly one. */
  accounting_export: { units: 1, price: { CZK: 1900, EUR: 100 }, plans: ["free"] },
} as const satisfies Record<string, { units: number; price: Record<PlanCurrency, number>; plans: readonly PlanKey[] }>;
export type PackKey = keyof typeof PACKS;
export const PACK_KEYS = Object.keys(PACKS) as PackKey[];

/**
 * Add-ons billed every month while they run, per unit. On a card
 * subscription they are extra items of it (so they end with it); paid by
 * transfer they are prepaid for a month or a year like a plan period.
 * `units` is what one unit adds (company slots come in tens). Units bought
 * count only while the company's plan is one of `plans`.
 */
export const RECURRING_ADDONS = {
  /** A team member over PLAN_SEATS. */
  extra_user: { units: 1, price: { CZK: 7900, EUR: 300 }, plans: ["plus", "business"] },
  /** A partner in the net-income split over PLAN_PARTNERS. */
  extra_partner: { units: 1, price: { CZK: 2900, EUR: 100 }, plans: ["start", "plus", "business"] },
  /** Ten more companies the owners may create over MAX_OWNED_TENANTS (me.service.ts). */
  company_slots: { units: 10, price: { CZK: 9900, EUR: 400 }, plans: ["free", "start", "plus", "business"] },
} as const satisfies Record<string, { units: number; price: Record<PlanCurrency, number>; plans: readonly PlanKey[] }>;
export type RecurringAddonKey = keyof typeof RECURRING_ADDONS;
export const RECURRING_ADDON_KEYS = Object.keys(RECURRING_ADDONS) as RecurringAddonKey[];

/** Caps per order, so a typo can't buy a thousand of something. */
export const MAX_PACK_QUANTITY = 20;
export const MAX_ADDON_QUANTITY = 50;

export function isPackKey(value: unknown): value is PackKey {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(PACKS, value);
}

export function isRecurringAddonKey(value: unknown): value is RecurringAddonKey {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(RECURRING_ADDONS, value);
}

export function packOnPlan(pack: PackKey, plan: PlanKey): boolean {
  return (PACKS[pack].plans as readonly PlanKey[]).includes(plan);
}

export function addonOnPlan(addon: RecurringAddonKey, plan: PlanKey): boolean {
  return (RECURRING_ADDONS[addon].plans as readonly PlanKey[]).includes(plan);
}

/** The pack a `plan_required` refusal can offer for `resource` on `plan`, or null. */
export function packFor(resource: string, plan: PlanKey): PackKey | null {
  return isPackKey(resource) && packOnPlan(resource, plan) ? resource : null;
}

/** One pack or one unit of a recurring add-on for a month, by payment method. */
export function addonUnitPriceMinor(
  item: { kind: "pack"; key: PackKey } | { kind: "addon"; key: RecurringAddonKey },
  currency: PlanCurrency,
  method: PaymentMethod = "card",
): number {
  const card = item.kind === "pack" ? PACKS[item.key].price[currency] : RECURRING_ADDONS[item.key].price[currency];
  return method === "transfer" ? transferPriceMinor(card, currency) : card;
}

/**
 * A recurring add-on for one billing period. A yearly card subscription
 * bills its items yearly too (Stripe wants one interval per subscription),
 * at twelve monthly prices: add-ons have no yearly discount.
 */
export function addonPeriodPriceMinor(addon: RecurringAddonKey, currency: PlanCurrency, interval: BillingInterval, method: PaymentMethod = "card"): number {
  const unit = addonUnitPriceMinor({ kind: "addon", key: addon }, currency, method);
  return interval === "year" ? unit * 12 : unit;
}

type AddonPrice = { units: number; plans: readonly PlanKey[]; card: Record<PlanCurrency, number>; transfer: Record<PlanCurrency, number> };

/** Every pack and add-on with its card and transfer price in both currencies, for the billing page. */
export function addonPriceList(): { packs: Record<PackKey, AddonPrice>; recurring: Record<RecurringAddonKey, AddonPrice> } {
  const entry = (units: number, plans: readonly PlanKey[], card: Record<PlanCurrency, number>): AddonPrice => ({
    units,
    plans,
    card: { CZK: card.CZK, EUR: card.EUR },
    transfer: { CZK: transferPriceMinor(card.CZK, "CZK"), EUR: transferPriceMinor(card.EUR, "EUR") },
  });
  return {
    packs: Object.fromEntries(PACK_KEYS.map((k) => [k, entry(PACKS[k].units, PACKS[k].plans, PACKS[k].price)])) as Record<PackKey, AddonPrice>,
    recurring: Object.fromEntries(
      RECURRING_ADDON_KEYS.map((k) => [k, entry(RECURRING_ADDONS[k].units, RECURRING_ADDONS[k].plans, RECURRING_ADDONS[k].price)]),
    ) as Record<RecurringAddonKey, AddonPrice>,
  };
}
