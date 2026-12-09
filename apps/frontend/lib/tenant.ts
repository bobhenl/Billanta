import { cache } from 'react';
import { homeCurrencyForCountry, type DocumentLanguage, type HomeCurrency, type VatStatus } from '@faktur/cz-compliance';
import type { TemplateVar } from './template-vars';
import type { BankAccount } from './bank-account';
import type { TaxModel } from './net-income';
import { apiFetch, fetchMyCompanies } from './api-client';
import { taxCountryOf } from './tax-country';

export { ADVANCE_KINDS, vatStatusOf, type TaxAdvances } from './vat-status';
export { taxCountryOf } from './tax-country';
import type { TaxAdvances } from './vat-status';

/** `GET /api/v1/tenants/me` row (camelCase; the encrypted AI key is never returned). */
export type BuyerDetailsField = 'email' | 'phone' | 'ico' | 'dic';

export interface TenantSettings {
  id: string;
  companyName: string;
  legalName: string;
  ico: string | null;
  dic: string | null;
  /** Legacy, equal to vatStatus === 'payer'. */
  dicVatPayer: boolean;
  /** Optional so an older backend without it still renders (then derived from dicVatPayer, see vatStatusOf). */
  vatStatus?: VatStatus;
  /** OSVČ monthly advances by period for the dashboard deadlines (an old backend may still send the single-set object: read via normalizeTaxAdvances). */
  taxAdvances?: TaxAdvances;
  /** OSVČ: paušální režim yes / no; null or missing = not answered yet. */
  flatTaxRegime?: boolean | null;
  /** OSVČ: hlavní / vedlejší činnost; null or missing = not answered yet. */
  activityKind?: 'main' | 'secondary' | null;
  /** The days of the vedlejší činnost ("YYYY-MM-DD"), null = open on that side; missing on an older backend. */
  secondaryActivityFrom?: string | null;
  secondaryActivityTo?: string | null;
  /** Fields a customer must fill in on a buyer-details link (0054); missing on an older backend. */
  buyerDetailsRequired?: BuyerDetailsField[];
  addressStreet: string | null;
  addressCity: string | null;
  addressPostalCode: string | null;
  addressCountry: string;
  /** The tax country (0087): VAT rules, currency, exports. Missing on an older backend, then the address decides. */
  country?: string;
  /** DE Land / CH canton whose holidays count for due dates and deadlines (0145); null = national. */
  holidayRegion?: string | null;
  /** The currency of the books, CZK / EUR; follows `country`. */
  homeCurrency?: string;
  /** True once an invoice was issued: the country can no longer change. */
  countryLocked?: boolean;
  /** A pack country's further IDs (DE Steuernummer…), keyed as in taxIdFields; ico / dic hold the company and VAT ID. */
  taxIds?: Record<string, string>;
  email: string | null;
  phone: string | null;
  website: string | null;
  registryNote: string | null;
  /** ID datové schránky, lowercase; prefills the yearly přehled for ČSSZ. */
  dataBoxId?: string | null;
  /** Offices for the filings (0124): c_ufo / c_pracufo for EPO, the insurer and OSSZ for the přehledy. Missing on an older backend. */
  taxOffice?: number | null;
  taxWorkplace?: number | null;
  healthInsurer?: string | null;
  socialOffice?: number | null;
  /** Trvalý pobyt of an OSVČ for the filings (0124), when it differs from the business address. */
  residenceStreet?: string | null;
  residenceCity?: string | null;
  residencePostalCode?: string | null;
  /** Contact for the filings (0125) when it differs from the one on invoices. */
  filingEmail?: string | null;
  filingPhone?: string | null;
  bankAccountNumber: string | null;
  bankAccountBankCode: string | null;
  bankAccountIban: string | null;
  bankAccountSwift: string | null;
  /** The default document language (DOCUMENT_LANGUAGES), also the language of the company's notices. */
  defaultLocale: DocumentLanguage;
  defaultDueDays: number;
  defaultPaymentMethod: string;
  defaultNoteBelow: string | null;
  /** Settings → Invoices; see `formPrefs()` in invoices/new/load.ts. */
  invoiceFormPrefs: Partial<import('@/app/[locale]/(dashboard)/invoices/new/types').InvoiceFormPrefs> | null;
  /** Settings → E-maily (camelCase as stored); see backend tenants/email-prefs.ts. */
  emailPrefs?: Partial<EmailPrefs> | null;
  /** Settings → Country and documents (0155), stored shape; read through countryPrefsOf. Missing on an older backend. */
  countryPrefs?: Record<string, unknown> | null;
  /** Settings → Proměnné (lib/template-vars.ts). */
  templateVars?: TemplateVar[] | null;
  /** Settings → Způsoby úhrady (backend tenants/payment-methods.ts). */
  paymentMethods?: PaymentMethodDef[] | null;
  /** Settings → Veřejný profil (backend tenants/public-profile.ts); `{}` until first saved. */
  publicProfile?: Partial<PublicProfileSettings> | null;
  /** Settings → Modules; a missing key means enabled. */
  enabledModules?: Partial<Record<AppModule, boolean>> | null;
  subscriptionPlanId: string | null;
  subscriptionStatus: string | null;
  hasLogo: boolean;
  /** Demo playground (backend src/demo/); missing on an older backend. */
  isDemo?: boolean;
  demoKind?: import('./demo').AnyDemoKind | null;
  demoExpiresAt?: string | null;
  demoAiCallsLeft?: number | null;
  createdAt: string;
}

export interface PublicProfileSettings {
  enabled: boolean;
  slug: string | null;
  tagline: string | null;
  about: string | null;
  /** `id` is assigned by the backend on save; `unitPrice`/`unit` are what an order puts on the draft. */
  services: { id?: string | null; title: string; description: string | null; price: string | null; unitPrice?: number | null; unit?: string | null }[];
  show: { email: boolean; phone: boolean; website: boolean; address: boolean; ico: boolean; logo: boolean };
  contactCta: boolean;
  /**
   * Orders from the profile: each lands as a draft for review. `customItems` lets customers add
   * unpriced lines; `prepay` shows payment details with a QR code after ordering.
   */
  orders: { enabled: boolean; customItems: boolean; prepay: boolean };
  /** "Kontaktovat": a message form whose messages land in the notifications. */
  contactForm: boolean;
  /** "Zobrazit v katalogu firem": opt-in listing on /directory and the town page of `town` (a municipality slug). */
  directory: { enabled: boolean; trade: string | null; town: string | null };
}

export interface PaymentMethodDef {
  id: string;
  label: string;
  /** Built-in method it behaves as (QR code, reports, POHODA export). */
  base: 'bank_transfer' | 'cash' | 'card' | 'cash_on_delivery' | 'other';
  instructions: string | null;
}

export interface EmailPrefs {
  fromName: string | null;
  replyTo: string | null;
  bccMe: boolean;
  invoiceSubject: string | null;
  invoiceMessage: string | null;
  reminderSubject: string | null;
  reminderMessage: string | null;
  signature: string | null;
  attachPdf: boolean;
  attachIsdoc: boolean;
  accent: string;
}

/** Stored prefs with the backend's defaults filled in (mirrors `emailPrefsOf`). */
export function emailPrefsOf(stored: Partial<EmailPrefs> | null | undefined): EmailPrefs {
  const s = stored ?? {};
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null);
  return {
    fromName: str(s.fromName),
    replyTo: str(s.replyTo),
    bccMe: s.bccMe === true,
    invoiceSubject: str(s.invoiceSubject),
    invoiceMessage: str(s.invoiceMessage),
    reminderSubject: str(s.reminderSubject),
    reminderMessage: str(s.reminderMessage),
    signature: str(s.signature),
    attachPdf: s.attachPdf !== false,
    attachIsdoc: s.attachIsdoc === true,
    accent: typeof s.accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(s.accent) ? s.accent : '#4f46e5'
  };
}

export async function fetchTenant(): Promise<TenantSettings | null> {
  const rows = await apiFetch<TenantSettings[]>('/api/v1/tenants/me');
  return rows[0] ?? null;
}


/** The currency the company keeps its books in, from its tax country (CZK when unknown). */
export const fetchHomeCurrency = cache(async (): Promise<HomeCurrency> => homeCurrencyForCountry(taxCountryOf(await fetchTenant().catch(() => null))));

/** The company's tax country (CZ when unknown). */
export const fetchTaxCountry = cache(async (): Promise<string> => taxCountryOf(await fetchTenant().catch(() => null)));

/** The signed-in user's role in the active company (same choice as `apiFetch`). */
export async function fetchMyRole(): Promise<string | null> {
  const { active } = await fetchMyCompanies();
  return active.role ?? null;
}

export const canManage = (role: string | null) => role === 'owner' || role === 'admin';

/**
 * Someone besides the signed-in user can open the company's records: a
 * second member or an invitation still waiting. Per-record access locks and
 * "who sees what" hints only mean something then, so a one-person company
 * doesn't get them. Unknown (the call failed) counts as a team, so nothing
 * disappears by mistake.
 */
export const fetchHasTeam = cache(async (): Promise<boolean> =>
  hasTeam(await apiFetch<TeamShape>('/api/v1/team').catch(() => null))
);

type TeamShape = { members: unknown[]; invitations?: { expired?: boolean }[] };

/** `GET /api/v1/team` read as "more than one person": for pages that fetch the team anyway. */
export function hasTeam(team: TeamShape | null | undefined): boolean {
  if (!team) return true;
  return team.members.length > 1 || (team.invitations ?? []).some((i) => !i.expired);
}

/**
 * The tax model of "Po zdanění", or null when this member may not see it.
 * Owners, admins and members linked to a partner may; only the backend knows
 * the link, so a refusal is the answer rather than an error.
 */
export const fetchTaxModelAccess = cache(async (): Promise<{ model: TaxModel | null } | null> =>
  apiFetch<{ model: TaxModel | null }>('/api/v1/tenants/me/tax-model').catch(() => null)
);

export { PERMISSION_AREAS, APP_MODULES } from './access';
export type { PermissionArea, PermissionLevel, AppModule, PermissionAction } from './access';
import type { AppModule, PermissionAction, PermissionArea, PermissionLevel } from './access';
import type { PlanSummary } from './plan';
import type { UsageOverview } from './usage';

/** `GET /api/v1/tenants/me/access`: the member's effective access and the company's enabled modules. */
export interface MyAccess {
  role: string;
  permissions: Record<PermissionArea, PermissionLevel>;
  /** Effective finer actions (issue, send, settings sections…); missing from an older backend. */
  actions?: Partial<Record<PermissionAction, boolean>>;
  modules: Record<AppModule, boolean>;
  /** Effective plan and trial; missing from an older backend. */
  plan?: PlanSummary | null;
}

// The dashboard layout and most pages both ask for it; one call per request.
export const fetchMyAccess = cache(async (): Promise<MyAccess> => apiFetch<MyAccess>('/api/v1/tenants/me/access'));

/** This month's plan counters and feature access; null when the backend can't say (the page then shows no meter). */
export const fetchUsage = cache(async (): Promise<UsageOverview | null> => apiFetch<UsageOverview>('/api/v1/tenants/me/usage').catch(() => null));

export { canWrite, canDo } from './access';
import { canDo, canWrite } from './access';

/** Server components: whether the member may change things in `area` (see `canWrite`; a failed access fetch allows). */
export async function fetchCanWrite(area: PermissionArea | null): Promise<boolean> {
  return canWrite(await fetchMyAccess().catch(() => null), area);
}

/** Dashboard sections to leave out of the navigation for this member/company. */
export function hiddenSections(access: MyAccess | null): string[] {
  if (!access) return [];
  const hidden: string[] = [];
  const p = access.permissions;
  if (p.invoices === 'none') hidden.push('invoices');
  if (p.contacts === 'none') hidden.push('contacts');
  if (p.expenses === 'none' || !access.modules.expenses) hidden.push('expenses');
  if (p.bank === 'none' || !access.modules.bank) hidden.push('bank');
  if (p.projects === 'none' || !access.modules.time) hidden.push('time');
  if (p.recurring === 'none' || !access.modules.recurring) hidden.push('recurring');
  if (!canManage(access.role)) hidden.push('billing');
  return hidden;
}

/**
 * Settings pages that save under the backend's `ADMIN_PREFIXES`
 * (apps/backend/src/tenancy/role-access.guard.ts): only owners and admins
 * can use them, so other roles don't get a form that fails on save.
 */
export const MANAGER_SETTINGS = [
  'company',
  'invoices',
  'numbering',
  'emails',
  'country',
  'variables',
  'paymentMethods',
  'publicProfile',
  'modules',
  'team',
  'billing',
  'referrals',
  'accountantProfile',
  'backup',
  'import',
  'channels',
  'ai',
  'apiKeys',
  'connectedApps',
  'marketplaces'
] as const;
export type SettingsKey = (typeof MANAGER_SETTINGS)[number] | 'integrations' | 'exports';

/**
 * Settings pages an owner can hand to a member through a settings section
 * (Settings → Team), keyed to the action the backend checks on save. The
 * rest of `MANAGER_SETTINGS` stays with owners and admins.
 */
export const SETTINGS_SECTION_OF: Partial<Record<SettingsKey, PermissionAction>> = {
  company: 'settings.company',
  publicProfile: 'settings.company',
  numbering: 'settings.numbering',
  invoices: 'settings.templates',
  emails: 'settings.templates',
  country: 'settings.templates',
  variables: 'settings.templates',
  paymentMethods: 'settings.paymentMethods',
  integrations: 'settings.integrations',
  apiKeys: 'settings.apiKeys'
};

/** Whether the member may save the settings page `key`: owners and admins always, others through its section. */
export function mayEditSettings(access: MyAccess | null, key: SettingsKey): boolean {
  if (!access || canManage(access.role)) return true;
  const section = SETTINGS_SECTION_OF[key];
  return section !== undefined && canDo(access, section);
}

/** Server components: `mayEditSettings` for the signed-in member (a failed access fetch allows; the backend decides). */
export async function fetchMayEditSettings(key: SettingsKey): Promise<boolean> {
  return mayEditSettings(await fetchMyAccess().catch(() => null), key);
}

/** Settings pages this member's role can't use (switched-off modules are not counted here). */
export function forbiddenSettings(access: MyAccess | null): Set<SettingsKey> {
  const out = new Set<SettingsKey>();
  if (!access || canManage(access.role)) return out;
  for (const key of MANAGER_SETTINGS) if (!mayEditSettings(access, key)) out.add(key);
  // Without the section, the calendar feed is the only part of Integrace a non-admin can switch on, and the guard lets only accountants write there.
  if (access.role !== 'accountant' && !mayEditSettings(access, 'integrations')) out.add('integrations');
  if (!canDo(access, 'reports.export')) out.add('exports');
  return out;
}

export type { BankAccount } from './bank-account';
export { bankAccountLine } from './bank-account';

export async function fetchBankAccounts(): Promise<BankAccount[]> {
  return apiFetch<BankAccount[]>('/api/v1/tenants/me/bank-accounts');
}
