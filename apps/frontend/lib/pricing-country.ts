/**
 * /pricing per country: which currency a company there is charged in, and
 * which plan lines, comparison rows and add-ons are true for it. Pure and
 * client-safe; the facts about a country (`PricingCaps`) are worked out on
 * the server from its country pack (lib/pricing-caps.ts), so the browser
 * does not load every pack just to draw the price list.
 *
 * The rules branch on capabilities, never on a country code: a pack that
 * gains a return summary or an e-invoice format shows it here by itself.
 */
import { PLANS, startingPrice, type Plan, type PlanCurrency, type PlanKey, type PackKey, type RecurringAddonKey } from './plans';
import { PROPOSED_PLAN_PRICES, TIER_PRICES, pricingCurrencies, type ExtraPlanCurrency, type PriceTier } from './plan-currencies';

export type PricingCurrency = PlanCurrency | ExtraPlanCurrency;

export type PricingCaps = {
  /** CZ or SK: the Czech and Slovak tax modules, ISDOC, ARES / RPO, Pohoda and Money exports. */
  legacy: boolean;
  /** The company's home currency (CZK, EUR, GBP…). */
  home: string;
  /** The price list the company is charged from: base in the EU/EEA, by country outside it (PLAN_COUNTRY_TIERS). */
  tier: PriceTier;
  /** The one currency checkout sells in for this country, or null when the company may choose. */
  locked: PricingCurrency | null;
  /** Paid plans can be bought from there today (platformVatTreatment: CZ / SK by IČO, the rest of the EU by VIES, GB, AU, NZ, CA, US, SG, HK by a business number). */
  paidOnSale: boolean;
  /** The UBL e-invoice download every pack company gets (CZ / SK say ISDOC instead). */
  ubl: boolean;
  xrechnung: boolean;
  ksef: boolean;
  /** The EPC payment QR code on the PDF (euro IBAN accounts). */
  epcQr: boolean;
  /** EU VAT ID check against VIES. */
  vies: boolean;
  /** The pack's own tax calendar, with done and mute. */
  calendar: boolean;
  /** The pack's return summary form (VAT100, BAS, GST101A…), or null. */
  returnForm: string | null;
};

/** Net income split between partners: the Czech sole-trader maths, shown for a koruna home only. */
const netIncome = (c: PricingCaps) => c.home === 'CZK';
const legacy = (c: PricingCaps) => c.legacy;
const pack = (c: PricingCaps) => !c.legacy;

/**
 * The currency a company is charged in: koruna for a koruna home, euro for
 * a euro one. Any other home gets its own currency only when the build
 * switched the proposed prices on (NEXT_PUBLIC_PLAN_EXTRA_CURRENCIES) and
 * the table has it; until then, euro.
 */
export function chargeCurrencyFor(home: string, flag?: string): PricingCurrency {
  const chargeable = pricingCurrencies(flag) as string[];
  return chargeable.includes(home) ? (home as PricingCurrency) : 'EUR';
}

/**
 * What the manual switch offers. Koruna only to a Czech company (a German
 * visitor asked why the page showed Kč at all); euro to everyone; plus the
 * country's own currency when it can be charged. One option hides the switch.
 */
export function currencyOptions(home: string, flag?: string, locked: PricingCurrency | null = null): PricingCurrency[] {
  // Checkout sells in this one currency only, so the page offers no other.
  if (locked) return [locked];
  const own = chargeCurrencyFor(home, flag);
  if (own === 'CZK') return ['CZK', 'EUR'];
  return own === 'EUR' ? ['EUR'] : ['EUR', own];
}

/** Packs and add-ons are priced in koruna and euro only; any other plan currency shows them in euro. */
export const addonCurrencyFor = (currency: PricingCurrency): PlanCurrency => (currency === 'CZK' ? 'CZK' : 'EUR');

/** The currency the page opens in: the locked one, else the country's own (chargeCurrencyFor). */
export const initialCurrency = (caps: Pick<PricingCaps, 'home' | 'locked'>, flag?: string): PricingCurrency =>
  caps.locked ?? chargeCurrencyFor(caps.home, flag);

/**
 * Per-month price of a plan in any chargeable currency on the company's
 * list (PricingCaps.tier); Free is free everywhere. A tier without the
 * currency falls back to the base list, as the backend's cardPlanPriceMinor.
 */
export function planPrice(plan: Plan, currency: PricingCurrency, tier: PriceTier = 'base'): { monthly: number; yearly: number } {
  if (plan.key === 'free') return { monthly: 0, yearly: 0 };
  const tiered = tier === 'base' ? undefined : TIER_PRICES[tier][currency]?.[plan.key];
  if (tiered) return tiered;
  if (currency === 'CZK' || currency === 'EUR') return plan.price[currency];
  return PROPOSED_PLAN_PRICES[plan.key][currency];
}

/**
 * The "from" price of marketing copy ("od 4,99 €"): the cheapest paid plan
 * billed yearly, per month, in the currency and on the list /pricing would
 * open with for `caps`. Without a known country, the base euro price.
 */
export function fromPrice(caps: Pick<PricingCaps, 'home' | 'locked' | 'tier'> | null, flag?: string): { value: number; currency: PricingCurrency } {
  if (!caps) return { value: startingPrice('EUR'), currency: 'EUR' };
  const currency = initialCurrency(caps, flag);
  const paid = PLANS.filter((p) => p.key !== 'free');
  return { value: Math.min(...paid.map((p) => planPrice(p, currency, caps.tier).yearly)), currency };
}

/**
 * The lines of each plan card, in order, with who they are true for. The
 * card shows the first five that apply. `standards` and `packTax` are
 * composed per country (pricing.standards.*, pricing.packTax.*); the rest
 * are `pricing.plans.<plan>.features.<id>`.
 */
type Rule = (c: PricingCaps) => boolean;
const all: Rule = () => true;
export const PLAN_LINES: Record<PlanKey, readonly (readonly [id: string, when: Rule])[]> = {
  free: [
    ['docs', all],
    ['users', all],
    ['isdoc', legacy],
    ['standards', (c) => pack(c) && standardsOf(c).length > 0],
    ['ai', all],
    ['czTax', legacy],
    ['packTax', (c) => pack(c) && (c.calendar || c.returnForm != null)],
    ['csv', pack],
    ['timeBackups', all]
  ],
  start: [
    ['unlimited', all],
    ['bankPaypal', all],
    ['reminders', all],
    ['recurringPortal', all],
    ['incomeTax', legacy],
    ['pohoda', legacy],
    ['api1k', all],
    ['ai30', all],
    ['accountantFree', all],
    ['noFooter', all]
  ],
  plus: [
    ['allStart', all],
    ['ai150', all],
    ['vatFilings', legacy],
    ['cards', all],
    ['users3', all],
    ['api10k', all],
    ['priority', all]
  ],
  business: [
    ['allPlus', all],
    ['netIncome', netIncome],
    ['users10', all],
    ['ai500', all],
    ['api50k', all],
    ['priority', all]
  ]
};

/** The ids of the composed lines; every other id is a message under `features`. */
export const COMPOSED_LINES = ['standards', 'packTax'] as const;

export const planLines = (plan: PlanKey, caps: PricingCaps): string[] => PLAN_LINES[plan].filter(([, when]) => when(caps)).map(([id]) => id);

/** The pack's e-invoice and payment standards, as `pricing.standards.*` keys. */
export function standardsOf(c: PricingCaps): ('ubl' | 'xrechnung' | 'ksef' | 'epcQr' | 'vies')[] {
  return [c.ubl && 'ubl', c.xrechnung && 'xrechnung', c.ksef && 'ksef', c.epcQr && 'epcQr', c.vies && 'vies'].filter(
    (k): k is 'ubl' | 'xrechnung' | 'ksef' | 'epcQr' | 'vies' => typeof k === 'string'
  );
}

/** Which `pricing.packTax.*` line a pack gets: its calendar, its return summary, or both. */
export function packTaxVariant(c: PricingCaps): 'calendarReturn' | 'calendar' | 'return' | null {
  if (c.legacy) return null;
  if (c.calendar && c.returnForm) return 'calendarReturn';
  if (c.calendar) return 'calendar';
  return c.returnForm ? 'return' : null;
}

/** Comparison rows (COMPARISON in lib/plans.ts) that hold for some countries only; the rest hold everywhere. */
export const COMPARE_ROW_WHEN: Partial<Record<string, Rule>> = {
  isdoc: legacy,
  standards: (c) => pack(c) && standardsOf(c).length > 0,
  vatLimit: legacy,
  annual: legacy,
  vatFilings: legacy,
  vatFilingsSk: legacy,
  netIncome,
  accountantExport: legacy,
  packCalendar: (c) => pack(c) && c.calendar,
  returnSummary: (c) => pack(c) && c.returnForm != null,
  csvExport: pack
};

export const compareRowApplies = (row: string, caps: PricingCaps): boolean => COMPARE_ROW_WHEN[row]?.(caps) ?? true;

/** The comparison table, translated on the server (compareCopy in lib/plan-comparison.ts). */
export type CompareCopy = {
  title: string;
  feature: string;
  yes: string;
  no: string;
  /** Phone-only hint that the table scrolls sideways. */
  swipe: string;
  /**
   * `key`: the COMPARISON row, filtered per country. `hint`: a pack or
   * add-on raises this row's limit; links to the add-ons section.
   */
  groups: { label: string; rows: { key: string; label: string; cells: (string | boolean)[]; hint?: string }[] }[];
};

/** "UBL, XRechnung and EPC QR codes": the pack's standards as one capitalised line. */
export function standardsLine(c: PricingCaps, labels: Record<string, string>, intlTag: string): string {
  const text = new Intl.ListFormat(intlTag, { type: 'conjunction' }).format(standardsOf(c).map((k) => labels[k] ?? k));
  return text.charAt(0).toLocaleUpperCase(intlTag) + text.slice(1);
}

/** The groups and rows true for a company in the country of `c`, with `{country}` and `{form}` filled in. */
export function comparisonGroupsFor(
  groups: CompareCopy['groups'],
  c: PricingCaps,
  opts: { countryName: string; standards: string }
): CompareCopy['groups'] {
  const fill = (text: string) => text.replace('{country}', opts.countryName).replace('{form}', c.returnForm ?? '');
  return groups
    .map((group) => ({
      ...group,
      rows: group.rows.filter((row) => compareRowApplies(row.key, c)).map((row) => ({ ...row, label: row.key === 'standards' ? opts.standards : fill(row.label) }))
    }))
    .filter((group) => group.rows.length > 0);
}

/** Packs and add-ons that only make sense where the feature they top up exists. */
const ADDON_WHEN: Partial<Record<PackKey | RecurringAddonKey, Rule>> = {
  vat_filings: legacy,
  accounting_export: legacy,
  extra_partner: netIncome
};

export const addonApplies = (key: PackKey | RecurringAddonKey, caps: PricingCaps): boolean => ADDON_WHEN[key]?.(caps) ?? true;
