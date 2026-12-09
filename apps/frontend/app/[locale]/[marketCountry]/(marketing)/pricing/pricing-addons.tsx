import { PackageOpen, Repeat } from 'lucide-react';
import { PACKS, RECURRING_ADDONS, transferPrice, type PackKey, type PlanCurrency, type RecurringAddonKey } from '@/lib/plans';

export type AddonItemCopy = { key: PackKey | RecurringAddonKey; name: string; body: string; plans: string };

/** The add-ons section, resolved on the server like the comparison table. */
export type AddonsCopy = {
  title: string;
  lead: string;
  packsTitle: string;
  recurringTitle: string;
  perMonth: string;
  /** Contains `{price}`, replaced with the bank-transfer price; empty where transfer is not offered. */
  transferPrice: string;
  packs: AddonItemCopy[];
  recurring: AddonItemCopy[];
  notes: string[];
  /** `notes` for a company outside Czechia and Slovakia: no transfer, no IČO. */
  notesPack: string[];
  /** Contains `{currency}`: why the add-ons are in euro next to plans in another currency. */
  currencyNote: string;
};

/**
 * Packs and recurring add-ons under the plan table, in the currency the
 * switch above the cards shows, or in euro when the plans are in a currency
 * the add-ons have no price in yet (`note` says so). `copy` comes already
 * filtered to the add-ons the picked country gets. Bought in the app; this
 * only lists them.
 */
export function PricingAddons({
  copy,
  currency,
  money,
  note
}: {
  copy: AddonsCopy;
  currency: PlanCurrency;
  money: (value: number) => string;
  note?: string;
}) {
  const card = (item: AddonItemCopy, price: number, recurring: boolean) => (
    <li key={item.key} className="flex flex-col rounded-2xl border border-border bg-card p-4">
      <h4 className="font-bold">{item.name}</h4>
      <p className="mt-1 flex items-baseline gap-1">
        <span className="text-xl font-extrabold tracking-tight">{money(price)}</span>
        {recurring && <span className="text-sm text-muted-foreground">{copy.perMonth}</span>}
      </p>
      {/* Transfer is CZK-only, as for the plans. */}
      <p className="h-4 text-xs text-muted-foreground">
        {currency === 'CZK' && copy.transferPrice ? copy.transferPrice.replace('{price}', money(transferPrice(price, currency))) : ''}
      </p>
      <p className="mt-2 flex-1 text-sm text-muted-foreground">{item.body}</p>
      <p className="mt-2 text-xs font-medium">{item.plans}</p>
    </li>
  );

  return (
    <section id="addons" className="mt-10 scroll-mt-20">
      <h2 className="text-xl font-bold tracking-tight">{copy.title}</h2>
      <p className="mt-2 max-w-3xl text-muted-foreground">{copy.lead}</p>

      <h3 className="mt-5 flex items-center gap-2 font-semibold">
        <PackageOpen className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        {copy.packsTitle}
      </h3>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {copy.packs.map((item) => card(item, PACKS[item.key as PackKey].price[currency], false))}
      </ul>

      <h3 className="mt-6 flex items-center gap-2 font-semibold">
        <Repeat className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        {copy.recurringTitle}
      </h3>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {copy.recurring.map((item) => card(item, RECURRING_ADDONS[item.key as RecurringAddonKey].price[currency], true))}
      </ul>

      <ul className="mt-4 max-w-3xl space-y-1 text-sm text-muted-foreground">
        {[...(note ? [note] : []), ...copy.notes].map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </section>
  );
}
