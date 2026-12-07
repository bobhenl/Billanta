import type { ComponentType } from 'react';
import {
  Archive,
  BellRing,
  Building2,
  Calculator,
  Coins,
  CreditCard,
  FileCheck2,
  FileSignature,
  FileSpreadsheet,
  FileText,
  Files,
  FolderInput,
  Globe2,
  History,
  Landmark,
  Languages,
  Mail,
  Mic,
  QrCode,
  Receipt,
  RefreshCw,
  Repeat,
  ShieldCheck,
  Sparkles,
  Store,
  Timer,
  UserCheck,
  Users,
  Wallet,
  Webhook
} from 'lucide-react';
import type { DemoViewRole } from './demo';

/**
 * Public feature landing pages (`/features/<slug>`). Each describes a feature
 * the app really has; the copy lives in `featurePages.items.<key>` and must
 * stay true to the product – no invented numbers or promises. Slugs are
 * Czech in every locale (same as `/invoicing`), so hreflang alternates
 * share one path.
 */
export const FEATURE_PAGES = [
  { slug: 'qr-payments', key: 'qr', icon: QrCode },
  { slug: 'company-lookup-ares', key: 'registry', icon: Building2 },
  { slug: 'isdoc', key: 'isdoc', icon: FileText },
  { slug: 'required-fields-check', key: 'requirements', icon: ShieldCheck },
  { slug: 'payment-reminders', key: 'reminders', icon: BellRing },
  { slug: 'payment-matching', key: 'bankMatching', icon: Landmark },
  { slug: 'fio-bank-sync', key: 'bankSync', icon: RefreshCw },
  { slug: 'recurring-invoices', key: 'recurring', icon: Repeat },
  { slug: 'partial-payments', key: 'partialPayments', icon: Coins },
  { slug: 'voice-invoicing', key: 'voice', icon: Mic },
  { slug: 'ai-invoice-prefill', key: 'aiPrefill', icon: Sparkles },
  { slug: 'expense-tracking', key: 'expenses', icon: Receipt },
  { slug: 'time-tracking', key: 'time', icon: Timer },
  { slug: 'vat-returns-epo', key: 'vat', icon: FileCheck2 },
  { slug: 'accountant-export', key: 'accounting', icon: FileSpreadsheet },
  { slug: 'api-webhooks', key: 'integrations', icon: Webhook },
  { slug: 'quotes-and-proforma-invoices', key: 'quotes', icon: FileSignature },
  { slug: 'foreign-currency-invoices', key: 'currencies', icon: Globe2 },
  { slug: 'bilingual-invoices', key: 'bilingual', icon: Languages },
  { slug: 'templates-and-bulk-invoicing', key: 'templates', icon: Files },
  { slug: 'card-payments', key: 'cardPayments', icon: CreditCard },
  { slug: 'custom-payment-methods', key: 'paymentMethods', icon: Wallet },
  { slug: 'emails-and-variables', key: 'emails', icon: Mail },
  { slug: 'client-portal', key: 'clientPortal', icon: UserCheck },
  { slug: 'public-company-profile', key: 'publicProfile', icon: Store },
  { slug: 'data-backups', key: 'backups', icon: Archive },
  { slug: 'team-and-roles', key: 'team', icon: Users },
  { slug: 'multiple-companies', key: 'companies', icon: Building2 },
  { slug: 'switch-from-another-app', key: 'migration', icon: FolderInput },
  { slug: 'tax-estimate', key: 'taxEstimate', icon: Calculator },
  { slug: 'audit-log', key: 'auditLog', icon: History }
] as const satisfies readonly { slug: string; key: string; icon: ComponentType<{ className?: string }> }[];

export type FeaturePage = (typeof FEATURE_PAGES)[number];

/** Features the demo can't show: they need a real bank, card processor, phone, import file or a second company. */
const NOT_IN_DEMO: ReadonlySet<string> = new Set(['bankSync', 'cardPayments', 'voice', 'integrations', 'migration', 'backups', 'companies']);

/** Features best seen through a colleague's eyes in the demo (`/demo?view=`). */
const DEMO_VIEW: Readonly<Record<string, DemoViewRole>> = { accounting: 'accountant', vat: 'accountant', team: 'accountant' };

/** How the feature's page offers the demo, or null when the demo can't show it. */
export function featureDemo(key: string): { view: DemoViewRole } | null {
  return NOT_IN_DEMO.has(key) ? null : { view: DEMO_VIEW[key] ?? 'owner' };
}

export function getFeaturePage(slug: string): FeaturePage | undefined {
  return FEATURE_PAGES.find((f) => f.slug === slug);
}

/**
 * Hand-picked links for pages with a longer write-up (`items.<key>.details`):
 * the features, calculators, guides and letter templates the text talks
 * about. Pages without an entry fall back to `relatedFeaturePages`.
 */
export type FeatureLink =
  | { kind: 'feature'; slug: string }
  | { kind: 'calculator'; slug: string }
  | { kind: 'guide'; slug: string }
  | { kind: 'template'; slug: string }
  | { kind: 'reminder'; slug: string };

const f = (slug: string): FeatureLink => ({ kind: 'feature', slug });
const calc = (slug: string): FeatureLink => ({ kind: 'calculator', slug });

export const FEATURE_LINKS: Readonly<Record<string, readonly FeatureLink[]>> = {
  voice: [f('ai-invoice-prefill'), f('company-lookup-ares'), f('required-fields-check'), calc('company-lookup')],
  bilingual: [f('foreign-currency-invoices'), f('required-fields-check'), f('emails-and-variables'), calc('cnb-exchange-rates'), calc('invoice-requirements')],
  emails: [f('payment-reminders'), f('isdoc'), f('client-portal'), f('qr-payments'), { kind: 'reminder', slug: 'payment-reminder' }],
  team: [f('audit-log'), f('multiple-companies'), f('accountant-export'), calc('tax-calendar')],
  expenses: [f('payment-matching'), f('accountant-export'), f('vat-returns-epo'), f('tax-estimate'), calc('vat'), calc('self-employed-tax')],
  publicProfile: [f('client-portal'), f('qr-payments'), f('company-lookup-ares'), calc('company-lookup')],
  templates: [f('quotes-and-proforma-invoices'), f('emails-and-variables'), f('foreign-currency-invoices'), { kind: 'template', slug: 'proforma-invoice' }, { kind: 'template', slug: 'vat-payer' }],
  partialPayments: [f('payment-matching'), f('qr-payments'), f('payment-reminders'), f('card-payments'), calc('qr-payment')],
  reminders: [f('emails-and-variables'), f('partial-payments'), f('payment-matching'), f('client-portal'), { kind: 'reminder', slug: 'payment-reminder' }, { kind: 'reminder', slug: 'payment-demand' }, calc('due-date')],
  accounting: [f('expense-tracking'), f('isdoc'), f('vat-returns-epo'), f('team-and-roles'), f('data-backups'), calc('cnb-exchange-rates')],
  isdoc: [f('required-fields-check'), f('accountant-export'), f('emails-and-variables'), calc('isdoc-viewer'), calc('invoice-requirements'), { kind: 'guide', slug: 'e-invoicing-slovakia-2027' }],
  vat: [f('expense-tracking'), f('accountant-export'), f('foreign-currency-invoices'), calc('vat'), calc('tax-calendar'), calc('unreliable-vat-payer'), { kind: 'guide', slug: 'vat-return-control-statement' }, { kind: 'guide', slug: 'identified-person' }],
  integrations: [f('team-and-roles'), f('ai-invoice-prefill'), f('time-tracking'), f('templates-and-bulk-invoicing'), calc('tax-calendar')],
  companies: [f('team-and-roles'), f('company-lookup-ares'), f('data-backups'), f('switch-from-another-app'), calc('company-lookup')]
};

/** A few neighbours for internal linking, wrapping around the list. */
export function relatedFeaturePages(slug: string, count = 3): FeaturePage[] {
  const i = FEATURE_PAGES.findIndex((f) => f.slug === slug);
  return Array.from({ length: count }, (_, n) => FEATURE_PAGES[(i + 1 + n) % FEATURE_PAGES.length]!);
}
