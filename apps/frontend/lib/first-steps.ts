// Client-safe (no next/headers): the dashboard's "První kroky" checklist.

import { countryFeatures } from '@faktur/cz-compliance';

export const FIRST_STEP_IDS = ['company', 'bank', 'logo', 'contact', 'invoice'] as const;
export type FirstStepId = (typeof FIRST_STEP_IDS)[number];

export interface FirstStep {
  id: FirstStepId;
  href: string;
  done: boolean;
  /** Another hint than the step's usual one (no payment QR to promise in this country). */
  hint?: 'hintNoQr';
}

/** A company younger than this still gets the card once it has issued an invoice. */
export const FIRST_STEPS_DAYS = 60;

/** Registries whose company ID the invoice must carry; a pack country may have none. */
const ICO_COUNTRIES = new Set(['CZ', 'SK']);

export interface FirstStepsInput {
  tenant: {
    legalName: string | null;
    ico: string | null;
    addressStreet: string | null;
    addressCity: string | null;
    bankAccountNumber: string | null;
    bankAccountIban: string | null;
    hasLogo: boolean;
    isDemo?: boolean;
    createdAt: string;
  };
  country: string;
  /** Issued invoices and proformas, and the contact count (`GET /dashboard/usage`). */
  usage: { documents: { invoices: number; proformas: number }; contactCount: number };
  /** Company settings (Fakturační údaje), contacts and invoices the member may edit. */
  can: { company: boolean; contacts: boolean; invoices: boolean };
  /** The member's saved `showFirstSteps`; false = hidden for good. */
  show: boolean;
  now?: Date;
}

const filled = (v: string | null | undefined) => !!v?.trim();

/**
 * The steps this member can act on, ticked from the company's real data
 * (never from clicks, so a step done elsewhere still counts). Null when
 * there is nothing to show: hidden, all done, a demo, or an established
 * company that the card would only nag.
 */
export function firstSteps({ tenant, country, usage, can, show, now = new Date() }: FirstStepsInput): FirstStep[] | null {
  // The demo comes pre-filled and is thrown away: a checklist there teaches nothing.
  if (!show || tenant.isDemo) return null;
  const invoiced = usage.documents.invoices + usage.documents.proformas > 0;
  const ageDays = (now.getTime() - new Date(tenant.createdAt).getTime()) / 86_400_000;
  // Older companies that already invoice have long found their way around.
  if (invoiced && !(ageDays < FIRST_STEPS_DAYS)) return null;
  const steps: FirstStep[] = [];
  if (can.company) {
    steps.push({
      id: 'company',
      href: '/settings/company',
      done: filled(tenant.legalName) && filled(tenant.addressStreet) && filled(tenant.addressCity) && (filled(tenant.ico) || !ICO_COUNTRIES.has(country))
    });
    // The account is what the QR payment on every invoice is built from, where the country has one.
    steps.push({
      id: 'bank',
      href: '/settings/company#bank',
      done: filled(tenant.bankAccountNumber) || filled(tenant.bankAccountIban),
      ...(countryFeatures(country).paymentQr ? {} : { hint: 'hintNoQr' as const })
    });
    steps.push({ id: 'logo', href: '/settings/company', done: tenant.hasLogo });
  }
  if (can.contacts) steps.push({ id: 'contact', href: '/contacts?new=1', done: usage.contactCount > 0 });
  if (can.invoices) steps.push({ id: 'invoice', href: '/invoices/new', done: invoiced });
  // One or two steps is not a checklist, and all done means the card has served its purpose.
  if (steps.length < 2 || steps.every((s) => s.done)) return null;
  return steps;
}
