// What the Ctrl+K palette can open: actions, pages and the parts of a page
// worth finding on their own. Plain data, so a test can check that every
// settings route is in it (palette-index.test.ts).
import { countryPack, isLegacyCountry } from '@faktur/cz-compliance';
import { IMPORT_APPS } from './import-apps';
import {
  BarChart3,
  Bell,
  BellRing,
  Blocks,
  Braces,
  Bot,
  Briefcase,
  Building2,
  Calculator,
  Coins,
  CreditCard,
  DatabaseBackup,
  Eye,
  Fingerprint,
  FileLock2,
  FileStack,
  FileUp,
  Flag,
  Gift,
  ListFilter,
  MailWarning,
  Paperclip,
  Scale,
  ShieldAlert,
  Download,
  FilePlus2,
  FileSliders,
  FileText,
  FolderInput,
  Globe,
  Hash,
  KeyRound,
  Landmark,
  Timer,
  LayoutDashboard,
  LayoutTemplate,
  Mail,
  MessageCircle,
  Plug,
  Receipt,
  ReceiptText,
  SearchCheck,
  Settings,
  Store,
  UserCog,
  UserPlus,
  Users,
  Wallet,
  Webhook,
  History,
  LockKeyhole,
  ShieldCheck,
  type LucideIcon
} from 'lucide-react';

export interface Entry {
  key: string;
  href: string;
  icon: LucideIcon;
  /** Message key for the label (root namespace). */
  label: string;
  /** Section(s) in `hidden` that remove this entry. */
  section?: string | readonly string[];
  shortcut?: string;
}

/** Also the phone tab bar's "+" panel (`mobile-bottom-nav.tsx`). */
export const ACTIONS: Entry[] = [
  { key: 'newInvoice', href: '/invoices/new', icon: FilePlus2, label: 'palette.actions.newInvoice', section: 'createInvoices', shortcut: 'N' },
  { key: 'newProforma', href: '/invoices/new?type=proforma', icon: ReceiptText, label: 'palette.actions.newProforma', section: 'createInvoices', shortcut: 'P' },
  { key: 'newQuote', href: '/invoices/new?type=quote', icon: FileText, label: 'palette.actions.newQuote', section: 'quotes' },
  { key: 'newExpense', href: '/expenses/new', icon: Receipt, label: 'palette.actions.newExpense', section: 'createExpenses', shortcut: 'V' },
  { key: 'newContact', href: '/contacts?new=1', icon: UserPlus, label: 'palette.actions.newContact', section: 'createContacts', shortcut: 'Z' },
  { key: 'bulk', href: '/invoices/bulk', icon: FileText, label: 'palette.actions.bulk', section: 'createInvoices' },
  { key: 'exportData', href: '/settings/exports', icon: Download, label: 'palette.actions.export', section: 'exports' },
  { key: 'invite', href: '/settings/team', icon: Users, label: 'palette.actions.invite', section: 'manage' }
];

export const PAGES: Entry[] = [
  { key: 'dashboard', href: '/dashboard', icon: LayoutDashboard, label: 'nav.dashboard', shortcut: 'G D' },
  { key: 'invoices', href: '/invoices', icon: FileText, label: 'nav.invoices', section: 'invoices', shortcut: 'G I' },
  { key: 'templates', href: '/invoices/templates', icon: LayoutTemplate, label: 'palette.pages.templates', section: 'invoices' },
  { key: 'expenses', href: '/expenses', icon: Receipt, label: 'nav.expenses', section: 'expenses', shortcut: 'G E' },
  { key: 'reports', href: '/reports', icon: BarChart3, label: 'nav.reports' },
  { key: 'netIncome', href: '/reports/net-income', icon: Wallet, label: 'palette.pages.netIncome', section: ['manage', 'czNetIncome'] },
  { key: 'paymentAudit', href: '/reports/payment-audit', icon: SearchCheck, label: 'palette.pages.paymentAudit', section: 'manage' },
  { key: 'taxReturn', href: '/reports/tax-return', icon: FileStack, label: 'palette.pages.taxReturn', section: 'taxReturn' },
  { key: 'flatTax', href: '/dashboard/calculators/flat-tax', icon: Scale, label: 'palette.pages.flatTax', section: 'czFlatTax' },
  { key: 'bank', href: '/bank', icon: Landmark, label: 'nav.bank', section: 'bank', shortcut: 'G B' },
  { key: 'bankRules', href: '/bank/rules', icon: ListFilter, label: 'bankRules.title', section: 'bank' },
  { key: 'time', href: '/time', icon: Timer, label: 'nav.time', section: 'time', shortcut: 'G T' },
  { key: 'contacts', href: '/contacts', icon: Users, label: 'nav.contacts', section: 'contacts', shortcut: 'G C' },
  { key: 'settings', href: '/settings', icon: Settings, label: 'nav.settings', shortcut: 'G S' },
  { key: 'activity', href: '/activity', icon: History, label: 'nav.activity' },
  { key: 'profile', href: '/settings/profile', icon: UserCog, label: 'settings.hub.items.profile.title' },
  { key: 'company', href: '/settings/company', icon: Building2, label: 'settings.hub.items.company.title', section: 'manage' },
  { key: 'companies', href: '/settings/companies', icon: Briefcase, label: 'settings.hub.items.companies.title' },
  { key: 'invoiceSettings', href: '/settings/invoices', icon: FileSliders, label: 'settings.hub.items.invoices.title', section: 'manage' },
  { key: 'modules', href: '/settings/modules', icon: Blocks, label: 'settings.hub.items.modules.title', section: 'manage' },
  { key: 'team', href: '/settings/team', icon: Users, label: 'settings.hub.items.team.title', section: 'manage' },
  { key: 'billing', href: '/billing', icon: CreditCard, label: 'nav.billing', section: 'billing' },
  { key: 'exports', href: '/settings/exports', icon: Download, label: 'settings.hub.items.exports.title', section: 'exports' },
  { key: 'backup', href: '/settings/backup', icon: DatabaseBackup, label: 'settings.hub.items.backup.title', section: 'manage' },
  { key: 'channels', href: '/settings/channels', icon: MessageCircle, label: 'settings.hub.items.channels.title', section: ['manage', 'chatBots'] },
  { key: 'ai', href: '/settings/ai', icon: Bot, label: 'settings.hub.items.ai.title', section: 'aiSettings' },
  { key: 'security', href: '/settings/security', icon: ShieldCheck, label: 'settings.hub.items.security.title' },
  // Personal, like the settings hub has it: every member manages their own ways to unlock.
  { key: 'confidential', href: '/settings/confidential', icon: LockKeyhole, label: 'settings.hub.items.confidential.title' },
  { key: 'apiKeys', href: '/settings/integrations/api-keys', icon: KeyRound, label: 'settings.hub.items.apiKeys.title', section: 'manage' },
  { key: 'connectedApps', href: '/settings/integrations#connected', icon: Plug, label: 'settings.hub.items.connectedApps.title', section: 'manage' },
  { key: 'notifications', href: '/settings/notifications', icon: Bell, label: 'settings.hub.items.notifications.title' },
  { key: 'emailNotifications', href: '/settings/email-notifications', icon: BellRing, label: 'settings.hub.items.emailNotifications.title' },
  { key: 'numbering', href: '/settings/numbering', icon: Hash, label: 'settings.hub.items.numbering.title', section: 'manage' },
  { key: 'emails', href: '/settings/emails', icon: Mail, label: 'settings.hub.items.emails.title', section: 'manage' },
  { key: 'variables', href: '/settings/variables', icon: Braces, label: 'settings.hub.items.variables.title', section: 'manage' },
  { key: 'paymentMethods', href: '/settings/payment-methods', icon: Wallet, label: 'settings.hub.items.paymentMethods.title', section: 'manage' },
  { key: 'country', href: '/settings/country', icon: Flag, label: 'settings.hub.items.country.title', section: 'manage' },
  // EET is a Czech register (layout hides czEet elsewhere, as the settings hub does).
  { key: 'eet', href: '/settings/eet', icon: Receipt, label: 'settings.hub.items.eet.title', section: ['manage', 'czEet'] },
  { key: 'marketplaces', href: '/settings/marketplaces', icon: Store, label: 'settings.hub.items.marketplaces.title', section: 'manage' },
  { key: 'publicProfile', href: '/settings/public-profile', icon: Globe, label: 'settings.hub.items.publicProfile.title', section: 'manage' },
  { key: 'accountantProfile', href: '/settings/accountant-profile', icon: Calculator, label: 'settings.hub.items.accountantProfile.title', section: ['manage', 'czSkDirectory'] },
  { key: 'import', href: '/settings/import', icon: FolderInput, label: 'settings.hub.items.import.title', section: 'manage' },
  { key: 'payoutImports', href: '/bank/payouts', icon: Coins, label: 'settings.hub.items.payoutImports.title', section: 'manage' },
  { key: 'integrations', href: '/settings/integrations', icon: Webhook, label: 'settings.hub.items.integrations.title', section: 'integrations' },
  { key: 'referrals', href: '/settings/referrals', icon: Gift, label: 'settings.hub.items.referrals.title' },
  // The public site, in this language (the logo leads to the dashboard).
  { key: 'website', href: '/', icon: Globe, label: 'common.userMenu.website' }
];

/**
 * Parts of a page worth finding on their own ("bankovní účet" lives inside
 * Fakturační údaje). Shown with the page they belong to as the hint.
 */
export const SECTIONS: (Entry & { parent: string })[] = [
  { key: 'bankAccounts', href: '/settings/company#bank-accounts', icon: Landmark, label: 'palette.sections.bankAccounts', parent: 'settings.hub.items.company.title', section: 'manage' },
  { key: 'logo', href: '/settings/company', icon: Building2, label: 'palette.sections.logo', parent: 'settings.hub.items.company.title', section: 'manage' },
  { key: 'invoiceFields', href: '/settings/invoices#fields', icon: FileSliders, label: 'palette.sections.invoiceFields', parent: 'settings.hub.items.invoices.title', section: 'manage' },
  { key: 'reminders', href: '/settings/invoices#reminders', icon: Bell, label: 'palette.sections.reminders', parent: 'settings.hub.items.invoices.title', section: 'manage' },
  { key: 'invoiceDefaults', href: '/settings/invoices#defaults', icon: FileSliders, label: 'palette.sections.invoiceDefaults', parent: 'settings.hub.items.invoices.title', section: 'manage' },
  { key: 'password', href: '/settings/profile#password', icon: KeyRound, label: 'palette.sections.password', parent: 'settings.hub.items.profile.title' },
  { key: 'preferences', href: '/settings/profile#preferences', icon: UserCog, label: 'palette.sections.preferences', parent: 'settings.hub.items.profile.title' },
  { key: 'cardPayments', href: '/settings/payment-methods', icon: CreditCard, label: 'palette.sections.cardPayments', parent: 'settings.hub.items.paymentMethods.title', section: 'manage' },
  { key: 'webhooks', href: '/settings/integrations/webhooks', icon: Webhook, label: 'palette.sections.webhooks', parent: 'settings.hub.items.integrations.title', section: 'integrations' },
  { key: 'calendar', href: '/settings/integrations#calendar', icon: Webhook, label: 'palette.sections.calendar', parent: 'settings.hub.items.integrations.title', section: 'integrations' },
  { key: 'aiAssistant', href: '/settings/integrations/assistant', icon: Bot, label: 'settings.integrationsHub.tabs.assistant', parent: 'settings.hub.items.integrations.title', section: 'manage' },
  { key: 'integrationCatalog', href: '/settings/integrations', icon: Plug, label: 'settings.integrationsHub.apps.catalogTitle', parent: 'settings.hub.items.integrations.title', section: 'integrations' },
  { key: 'epo', href: '/settings/exports#epo', icon: Download, label: 'palette.sections.epo', parent: 'settings.hub.items.exports.title', section: ['exports', 'czFilings'] },
  { key: 'bankStatement', href: '/bank', icon: FileUp, label: 'bank.connections.providers.statement.title', parent: 'nav.bank', section: 'bank' },
  { key: 'bankConnections', href: '/bank', icon: Landmark, label: 'palette.sections.bankConnections', parent: 'nav.bank', section: 'bank' },
  { key: 'exchangeRate', href: '/settings/invoices#exchange-rate', icon: FileSliders, label: 'palette.sections.exchangeRate', parent: 'settings.hub.items.invoices.title', section: 'manage' },
  { key: 'twoFactor', href: '/settings/security#two-factor', icon: ShieldCheck, label: 'settings.security.twoFactorTitle', parent: 'settings.hub.items.security.title' },
  { key: 'contactVisibility', href: '/contacts', icon: Users, label: 'contacts.detail.visibility.title', parent: 'palette.sections.contactVisibilityWhere', section: 'contacts' },
  // Důvěrný režim: each part of its settings page, the seal buttons and what the server sees.
  { key: 'sealDocuments', href: '/settings/confidential#seal', icon: FileLock2, label: 'vault.seal.button.company', parent: 'settings.hub.items.confidential.title' },
  { key: 'sealAttachments', href: '/settings/confidential#seal', icon: Paperclip, label: 'vault.sealFiles.button', parent: 'settings.hub.items.confidential.title' },
  { key: 'sealContacts', href: '/settings/confidential#seal', icon: Users, label: 'vault.sealContacts.button', parent: 'settings.hub.items.confidential.title' },
  { key: 'sealAmounts', href: '/settings/confidential#seal', icon: Wallet, label: 'vault.sealAmounts.button', parent: 'settings.hub.items.confidential.title' },
  { key: 'vaultMethods', href: '/settings/confidential#methods', icon: Fingerprint, label: 'palette.sections.vaultMethods', parent: 'settings.hub.items.confidential.title' },
  { key: 'vaultRecovery', href: '/settings/confidential#recovery', icon: KeyRound, label: 'vault.settings.recoveryTitle', parent: 'settings.hub.items.confidential.title', section: 'manage' },
  { key: 'vaultCategories', href: '/settings/confidential#categories', icon: LockKeyhole, label: 'vault.settings.categoriesTitle', parent: 'settings.hub.items.confidential.title' },
  { key: 'vaultEmails', href: '/settings/confidential#emails', icon: Mail, label: 'vault.emailSettings.title', parent: 'settings.hub.items.confidential.title', section: 'manage' },
  { key: 'vaultOutbox', href: '/settings/confidential#emails', icon: MailWarning, label: 'vault.outbox.title', parent: 'settings.hub.items.confidential.title' },
  { key: 'vaultDevice', href: '/settings/confidential#device', icon: ShieldAlert, label: 'vault.device.title', parent: 'settings.hub.items.confidential.title' },
  { key: 'vaultIntegrity', href: '/settings/confidential#integrity', icon: ShieldCheck, label: 'vaultPublic.integrity.title', parent: 'settings.hub.items.confidential.title' },
  { key: 'serverView', href: '/security/confidential#server', icon: Eye, label: 'vault.serverView.title', parent: 'palette.sections.serverViewWhere' }
];

/** The route an entry opens, without its #section or ?query. */
export const routeOf = (href: string): string => href.split(/[?#]/)[0] ?? href;

/** Every route the palette can open. */
export function indexedRoutes(): Set<string> {
  return new Set([...ACTIONS, ...PAGES, ...SECTIONS].map((e) => routeOf(e.href)));
}

/**
 * Keyword lists that name Czech things (IČO, Fio, ČNB, Pohoda, paušál…) have
 * a neutral twin, `palette.keywords.<key>Generic`, for a company elsewhere.
 */
const CZ_KEYWORDS = new Set(['company', 'import', 'bankConnections', 'exchangeRate', 'exportData', 'modules', 'invoiceDefaults']);

export function paletteKeywordKey(key: string, country: string): string {
  return CZ_KEYWORDS.has(key) && !isLegacyCountry(country) ? `palette.keywords.${key}Generic` : `palette.keywords.${key}`;
}

/** Entries a company finds by its own country's tax words (ABN, USt-IdNr., GST, MwSt.). */
const COUNTRY_TERM_KEYS = new Set(['company', 'country', 'invoiceDefaults']);

/**
 * The local names of the country's tax IDs and of its VAT, in every language
 * the pack spells them, so "ABN" or "Umsatzsteuer" finds the right page.
 * Empty for CZ / SK, whose words are in the messages already.
 */
export function paletteCountryTerms(key: string, country: string): string {
  if (!COUNTRY_TERM_KEYS.has(key) || isLegacyCountry(country)) return '';
  const pack = countryPack(country);
  if (!pack) return '';
  const words = [
    ...pack.taxIds.flatMap((id) => Object.values(id.label)),
    ...Object.values(pack.indirectTax.name),
    ...Object.values(pack.indirectTax.shortName ?? {})
  ];
  return [...new Set(words)].join(' ');
}

/** The import entry is also found by the name of the app a company moves from (Xero, Lexware…). */
export function paletteAppTerms(key: string): string {
  return key === 'import' ? IMPORT_APPS.map((app) => app.name).join(' ') : '';
}

/** Message lookups, so the keyword text can be built (and tested) without next-intl. */
export interface PaletteMessages {
  has: (key: string) => boolean;
  get: (key: string) => string;
}

/**
 * Everything an entry is found by besides its label: its keyword list (the
 * neutral one abroad), what its settings hub row says it does, the country's
 * own tax words and, for the import, the app names.
 */
export function paletteKeywords(key: string, country: string, messages: PaletteMessages): string {
  const local = paletteKeywordKey(key, country);
  const keywords = messages.has(local) ? local : `palette.keywords.${key}`;
  const legacy = isLegacyCountry(country);
  const hub = [`settings.hub.items.${key}.${legacy ? 'description' : 'descriptionGeneric'}`, `settings.hub.items.${key}.description`].find((k) => messages.has(k));
  return [messages.has(keywords) ? messages.get(keywords) : '', hub ? messages.get(hub) : '', paletteCountryTerms(key, country), paletteAppTerms(key)]
    .filter(Boolean)
    .join(' ');
}
