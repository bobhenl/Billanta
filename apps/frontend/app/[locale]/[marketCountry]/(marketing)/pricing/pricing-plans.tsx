'use client';

import { useEffect, useState } from 'react';
import { Check, ChevronDown, Gift } from 'lucide-react';
import { intlLocale } from '@/i18n/locales';
import { Link } from '@/i18n/navigation';
import { buttonClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';
import { paymentCopyKeys, yearlySaving, yearlySavingAmount } from '@/lib/billing-offer';
import { PACKS, transferPrice, type PackKey, type Plan } from '@/lib/plans';
import {
  addonApplies,
  addonCurrencyFor,
  comparisonGroupsFor,
  initialCurrency,
  currencyOptions,
  packTaxVariant,
  planLines,
  planPrice,
  standardsLine,
  type CompareCopy,
  type PricingCaps,
  type PricingCurrency
} from '@/lib/pricing-country';
import { useMarketingCountry } from '@/components/marketing-country';
import { PlanComparisonTable } from '@/components/plan-comparison-table';
import { PricingAddons, type AddonsCopy } from './pricing-addons';

/** The card names the five things that decide a plan; the table below has the rest. */
const CARD_FEATURES = 5;

/** `features` by line id (PLAN_LINES in lib/pricing-country.ts). */
export type PlanCopy = {
  name: string;
  tagline: string;
  /** `tagline` for a company outside Czechia and Slovakia, where it names a Czech or Slovak legal form. */
  taglinePack?: string;
  cta: string;
  features: Record<string, string>;
};

export type { CompareCopy };

type Labels = {
  country: string;
  /** `pricing.standards.*`: e-invoice and payment standards, joined into one line per country. */
  standards: Record<string, string>;
  /** `pricing.packTax.*`, with `{country}` and `{form}` still in. */
  packTax: Record<string, string>;
  limitsNotePack: string;
  /** Under the cards where paid plans can't be bought yet. */
  notOnSale: string;
  yearly: string;
  monthly: string;
  /** Badge on the yearly switch, `{percent}` filled from the shown prices; `yearlySaveUpTo` when plans save different amounts. */
  yearlySave: string;
  yearlySaveUpTo: string;
  /** Under a yearly price: `{amount}` saved a year against paying monthly. */
  savePerYear: string;
  /** Screen-reader text for the struck-through monthly price, `{price}` still in. */
  insteadOf: string;
  period: string;
  currency: string;
  perMonth: string;
  /** Contains `{total}`, replaced with the formatted yearly sum. */
  billedYearly: string;
  billedMonthly: string;
  forever: string;
  popular: string;
  /** What Free includes and what it lets you try once. */
  limitsNote: string;
  aiCreditNote: string;
  /** `notes` for a company outside Czechia and Slovakia. */
  notesPack: string[];
  /** Further one-line notes under the cards (trial terms, VAT). */
  notes: string[];
  /** Contains `{price}`, replaced with the per-month bank-transfer price. */
  transferPrice: string;
  /** `pricing.packHint.*` by pack key, `{price}` still in. */
  packHint: Record<string, string>;
};

/**
 * The plan cards with the switches above them (company country, billing
 * period, currency). The country decides the currency and which lines,
 * rows and add-ons are true there; the visitor may still switch the
 * currency, among those that can be charged. The server page passes every
 * string in, so this ships no message catalog. Every card links to signup;
 * the chosen plan rides along as `?plan=` for when checkout exists.
 */
export function PricingPlans({
  plans,
  copy,
  labels,
  locale,
  countries,
  countryNames,
  caps,
  initialCountry,
  comparison,
  addons,
  trial
}: {
  plans: Plan[];
  copy: Record<string, PlanCopy>;
  labels: Labels;
  locale: string;
  /** CZ, SK and the pack countries open on this deployment. */
  countries: string[];
  /** Their names from the server's Intl, so the browser's ICU cannot change the hydrated text. */
  countryNames: Record<string, string>;
  caps: Record<string, PricingCaps>;
  /** The locale's own country (defaultCountryFor), what the server rendered and the markup describes. */
  initialCountry: string;
  comparison: CompareCopy;
  /** Packs and recurring add-ons, priced in the currency the switch shows. */
  addons: AddonsCopy;
  /** The plan every new company tries for free, with its card line; null when the trial is off. */
  trial: { plan: string; label: string } | null;
}) {
  const [yearly, setYearly] = useState(true);
  // The header's country (the visitor's pick, else where the request came from), already known on
  // the server, so the first HTML shows its prices. Display only: checkout charges by the registered country.
  const shown = useMarketingCountry(initialCountry);
  const [country, setCountry] = useState(() => (caps[shown.country] ? shown.country : initialCountry));
  const c = caps[country] ?? caps[initialCountry]!;
  const [currency, setCurrency] = useState<PricingCurrency>(() => initialCurrency(c));

  function pickCountry(next: string) {
    const nextCaps = caps[next];
    if (!nextCaps) return;
    setCountry(next);
    setCurrency(initialCurrency(nextCaps));
  }
  // A pick in the header (or on another picker) moves the plans along.
  useEffect(() => {
    if (shown.chosen && shown.chosen !== country) pickCountry(shown.chosen);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown.chosen]);
  // "Compare plans" in the dashboard links to #compare: open the table it points at.
  useEffect(() => {
    if (window.location.hash !== '#compare') return;
    const table = document.getElementById('compare');
    if (table instanceof HTMLDetailsElement) {
      table.open = true;
      table.scrollIntoView({ block: 'start' });
    }
  }, []);

  const countryName = countryNames[country] ?? country;
  const format = (value: number, code: string) =>
    new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: code,
      minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
      maximumFractionDigits: 2
    }).format(value);
  const money = (value: number) => format(value, currency);
  const addonCurrency = addonCurrencyFor(currency);
  const addonMoney = (value: number) => format(value, addonCurrency);
  const symbol = (code: string) =>
    code === 'CZK' ? 'Kč' : code === 'EUR' ? '€' : (new Intl.NumberFormat(locale, { style: 'currency', currency: code }).formatToParts(0).find((p) => p.type === 'currency')?.value ?? code);

  const fill = (text: string) => text.replace('{country}', countryName).replace('{form}', c.returnForm ?? '');
  const standards = standardsLine(c, labels.standards, intlLocale(locale));
  // From the prices on screen, so the badge matches the currency and tier shown.
  const saving = yearlySaving(plans.map((plan) => planPrice(plan, currency, c.tier)));
  const savingBadge = saving ? (saving.upTo ? labels.yearlySaveUpTo : labels.yearlySave).replace('{percent}', String(saving.percent)) : undefined;
  // Bank transfer (koruna proformas) is for Czech and Slovak companies only.
  const transferOffered = paymentCopyKeys(c.legacy).transfer;
  const transferLine = transferOffered && currency === 'CZK';
  const lineText = (text: PlanCopy, id: string) => {
    if (id === 'standards') return standards;
    if (id === 'packTax') {
      const variant = packTaxVariant(c);
      return variant ? fill(labels.packTax[variant] ?? '') : '';
    }
    return text.features[id] ?? '';
  };
  // The pack that tops up a card line, so a card says what going over its limit costs.
  // Packs are priced in koruna and euro only, so a card in another currency leaves this out.
  const linePack = (planKey: string, id: string): PackKey | null => {
    const key: PackKey | null = id === 'docs' ? 'documents' : /^aid*$/.test(id) ? 'ai_credits' : /^apid+k$/.test(id) ? 'api_requests' : null;
    if (!key || (currency !== 'CZK' && currency !== 'EUR')) return null;
    return (PACKS[key].plans as readonly string[]).includes(planKey) && addonApplies(key, c) ? key : null;
  };
  const groups = comparisonGroupsFor(comparison.groups, c, { countryName, standards });
  const shownAddons: AddonsCopy = {
    ...addons,
    packs: addons.packs.filter((item) => addonApplies(item.key, c)),
    recurring: addons.recurring.filter((item) => addonApplies(item.key, c)),
    // Transfer, its surcharge and the IČO are for Czech and Slovak companies only.
    transferPrice: transferOffered ? addons.transferPrice : '',
    notes: c.legacy ? addons.notes : addons.notesPack
  };

  return (
    <>
      {/* Tighter on a phone so the switches take as few rows as they can. */}
      <div className="mt-6 flex flex-wrap items-center gap-2 sm:gap-3">
        <label className="inline-flex items-center gap-2 text-sm">
          <span className="sr-only">{labels.country}</span>
          <select
            className="min-h-10 rounded-full border border-border bg-card px-3 py-1.5 text-sm font-semibold"
            value={country}
            onChange={(e) => {
              pickCountry(e.target.value);
              shown.pick(e.target.value);
            }}
          >
            {countries.map((code) => (
              <option key={code} value={code}>
                {countryNames[code] ?? code}
              </option>
            ))}
          </select>
        </label>
        <Segmented
          label={labels.period}
          value={yearly ? 'y' : 'm'}
          onChange={(v) => setYearly(v === 'y')}
          options={[
            { value: 'y', label: labels.yearly, badge: savingBadge },
            { value: 'm', label: labels.monthly }
          ]}
        />
        {currencyOptions(c.home, undefined, c.locked).length > 1 && (
          <Segmented
            label={labels.currency}
            value={currency}
            onChange={(v) => setCurrency(v as PricingCurrency)}
            options={currencyOptions(c.home, undefined, c.locked).map((code) => ({ value: code, label: symbol(code) }))}
          />
        )}
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {plans.map((plan) => {
          const text = copy[plan.key];
          if (!text) return null;
          const price = planPrice(plan, currency, c.tier);
          const shown = yearly ? price.yearly : price.monthly;
          const free = price.monthly === 0;
          const saved = yearly ? yearlySavingAmount(price) : 0;
          return (
            <article
              key={plan.key}
              className={cn(
                'relative flex flex-col rounded-2xl border bg-card p-5',
                plan.popular ? 'border-primary shadow-md ring-1 ring-primary/30' : 'border-border'
              )}
            >
              {plan.popular && (
                <span className="absolute -top-2.5 left-5 rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-bold text-primary-foreground">
                  {labels.popular}
                </span>
              )}
              <h2 className="text-base font-bold">{text.name}</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">{(!c.legacy && text.taglinePack) || text.tagline}</p>
              <p className="mt-4 flex flex-wrap items-baseline gap-x-1.5 gap-y-0">
                <span className="text-3xl font-extrabold tracking-tight">{money(shown)}</span>
                {saved > 0 && (
                  <s className="text-base font-semibold text-muted-foreground">
                    <span className="sr-only">{labels.insteadOf.replace('{price}', money(price.monthly))}</span>
                    <span aria-hidden="true">{money(price.monthly)}</span>
                  </s>
                )}
                <span className="text-sm text-muted-foreground">{free ? labels.forever : labels.perMonth}</span>
              </p>
              {/* Empty lines keep the prices of side-by-side cards level; a phone stacks them, so they need no room there. */}
              <p className={cn('mt-0.5 h-4 text-xs text-muted-foreground', free && 'hidden sm:block')}>
                {free ? '' : yearly ? labels.billedYearly.replace('{total}', money(price.yearly * 12)) : labels.billedMonthly}
              </p>
              <p className={cn('mt-0.5 h-4 text-xs font-semibold text-success', !saved && 'hidden sm:block')}>
                {saved > 0 ? labels.savePerYear.replace('{amount}', money(saved)) : ''}
              </p>
              {/* The headline is the card price; transfer is for Czech and Slovak
                  companies in koruna only, so the dearer line shows only there. */}
              {transferOffered && (
                <p className={cn('mt-0.5 h-4 text-xs text-muted-foreground', (free || !transferLine) && 'hidden sm:block')}>
                  {free || !transferLine ? '' : labels.transferPrice.replace('{price}', money(transferPrice(shown, 'CZK')))}
                </p>
              )}
              <ul className="mt-4 flex-1 space-y-1.5 text-sm">
                {planLines(plan.key, c)
                  .slice(0, CARD_FEATURES)
                  .map((id) => (
                    <li key={id} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                      <span>
                        {lineText(text, id)}
                        {(() => {
                          const pack = linePack(plan.key, id);
                          const hint = pack ? labels.packHint[pack] : undefined;
                          return hint ? <span className="block text-xs text-muted-foreground">{hint.replace('{price}', addonMoney(PACKS[pack!].price[addonCurrency]))}</span> : null;
                        })()}
                      </span>
                    </li>
                  ))}
              </ul>
              <Link
                href={free ? '/signup' : `/signup?plan=${plan.key}`}
                className={cn(plan.popular ? buttonClass.primary : buttonClass.secondary, 'mt-5 px-5 py-2.5')}
              >
                {text.cta}
              </Link>
              {trial?.plan === plan.key && (
                <p className="mt-2 flex items-center justify-center gap-1.5 text-xs font-semibold text-primary">
                  <Gift className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {trial.label}
                </p>
              )}
            </article>
          );
        })}
      </div>

      <ul className="mt-4 max-w-3xl space-y-1 text-sm text-muted-foreground">
        {[...(c.paidOnSale ? [] : [labels.notOnSale]), c.legacy ? labels.limitsNote : labels.limitsNotePack, labels.aiCreditNote, ...(c.legacy ? labels.notes : labels.notesPack)].map((note) => (
          <li key={note}>{note}</li>
        ))}
      </ul>

      {/* Closed by default: most visitors decide from the cards. The table stays
          in the DOM, so it is still crawlable and one tap away. */}
      <details id="compare" className="group mt-10 scroll-mt-20">
        <summary className="inline-flex cursor-pointer list-none items-center gap-2 text-xl font-bold tracking-tight [&::-webkit-details-marker]:hidden">
          {comparison.title}
          <ChevronDown className="h-5 w-5 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <PlanComparisonTable copy={comparison} groups={groups} plans={plans.map((plan) => ({ key: plan.key, name: copy[plan.key]?.name ?? plan.key, popular: plan.popular }))} />
      </details>

      <PricingAddons
        copy={shownAddons}
        currency={addonCurrency}
        money={addonMoney}
        note={addonCurrency === currency ? undefined : addons.currencyNote.replace('{currency}', currency)}
      />
    </>
  );
}

function Segmented({
  label,
  value,
  onChange,
  options
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string; badge?: string }[];
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-full border border-border bg-card p-0.5 text-sm">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 font-semibold transition-colors sm:px-3',
            value === option.value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {option.label}
          {option.badge && (
            <span
              className={cn(
                'rounded-full px-1.5 py-px text-[10px] font-bold',
                // Inverted on the selected pill: a translucent white tint left 10px text under 4.5:1.
                value === option.value ? 'bg-primary-foreground text-primary' : 'bg-accent text-primary'
              )}
            >
              {option.badge}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
