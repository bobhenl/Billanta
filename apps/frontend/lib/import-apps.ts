/**
 * The invoicing apps of every country with a competitor comparison
 * (lib/competitor-markets), as sources of the import wizard.
 *
 * `kind` says how far the importer knows the app's export:
 * - `invoices`: its sales export is recognised as is (backend PROFILES);
 * - `contacts`: its customer list maps by its own column names, invoices go
 *   through the column mapping;
 * - `generic`: no public column list to build on, so both go through the
 *   column mapping. The wizard then gives only the app's name and a neutral
 *   "export as CSV" hint, never a menu path we have not checked.
 *
 * `source` points at a wizard source that already has its own export steps.
 */
export type ImportAppKind = 'invoices' | 'contacts' | 'generic';

export interface ImportApp {
  /** The brand key in lib/competitor-markets (also unique here). */
  key: string;
  name: string;
  kind: ImportAppKind;
  source?: 'invoiceNinja';
}

export const IMPORT_APPS: readonly ImportApp[] = [
  { key: 'xero', name: 'Xero', kind: 'generic' },
  { key: 'quickbooks', name: 'QuickBooks', kind: 'contacts' },
  { key: 'myob', name: 'MYOB', kind: 'invoices' },
  { key: 'freshbooks', name: 'FreshBooks', kind: 'generic' },
  { key: 'wave', name: 'Wave', kind: 'generic' },
  { key: 'zoho-invoice', name: 'Zoho Invoice', kind: 'generic' },
  { key: 'zoho-books', name: 'Zoho Books', kind: 'generic' },
  { key: 'invoice-ninja', name: 'Invoice Ninja', kind: 'generic', source: 'invoiceNinja' },
  { key: 'freeagent', name: 'FreeAgent', kind: 'generic' },
  { key: 'sage', name: 'Sage Accounting', kind: 'contacts' },
  { key: 'bigredcloud', name: 'Big Red Cloud', kind: 'generic' },
  { key: 'hnry', name: 'Hnry', kind: 'generic' },
  { key: 'fortnox', name: 'Fortnox', kind: 'generic' },
  { key: 'spiris', name: 'Spiris', kind: 'contacts' },
  { key: 'bokio', name: 'Bokio', kind: 'contacts' },
  { key: 'zervant', name: 'Zervant', kind: 'generic' },
  { key: 'holvi', name: 'Holvi', kind: 'generic' },
  { key: 'procountor-solo', name: 'Procountor Solo', kind: 'generic' },
  { key: 'dinero', name: 'Dinero', kind: 'contacts' },
  { key: 'e-conomic', name: 'e-conomic', kind: 'generic' },
  { key: 'billy', name: 'Billy', kind: 'generic' },
  { key: 'merit-aktiva', name: 'Merit Aktiva', kind: 'generic' },
  { key: 'simplbooks', name: 'SimplBooks', kind: 'generic' },
  { key: 'smartaccounts', name: 'SmartAccounts', kind: 'generic' },
  { key: 'pats-lv', name: 'pats.lv', kind: 'generic' },
  { key: 'jumis', name: 'Jumis Finance', kind: 'generic' },
  { key: 'invoice123', name: 'Invoice123', kind: 'generic' },
  { key: 'saskaita123', name: 'Sąskaita123', kind: 'generic' },
  { key: 'invoice-lt', name: 'invoice.lt', kind: 'generic' },
  { key: 'saskaita-plius', name: 'Sąskaita plius', kind: 'generic' },
  { key: 'epsilon-smart', name: 'Epsilon Smart', kind: 'generic' },
  { key: 'lexware-office', name: 'Lexware Office', kind: 'contacts' },
  { key: 'sevdesk', name: 'sevdesk', kind: 'contacts' },
  { key: 'papierkram', name: 'Papierkram', kind: 'generic' },
  { key: 'fastbill', name: 'FastBill', kind: 'generic' },
  { key: 'freefinance', name: 'FreeFinance', kind: 'contacts' },
  { key: 'prosaldo', name: 'ProSaldo.net', kind: 'generic' },
  { key: 'sumup-rechnungen', name: 'SumUp Rechnungen', kind: 'generic' },
  { key: 'bexio', name: 'bexio', kind: 'generic' },
  { key: 'smallinvoice', name: 'smallinvoice', kind: 'generic' },
  { key: 'abaninja', name: 'AbaNinja', kind: 'contacts' },
  { key: 'moneybird', name: 'Moneybird', kind: 'generic' },
  { key: 'jortt', name: 'Jortt', kind: 'generic' },
  { key: 'rompslomp', name: 'Rompslomp', kind: 'generic' },
  { key: 'e-boekhouden', name: 'e-Boekhouden.nl', kind: 'generic' },
  { key: 'billit', name: 'Billit', kind: 'generic' },
  { key: 'banqup', name: 'Banqup', kind: 'generic' },
  { key: 'odoo', name: 'Odoo', kind: 'generic' },
  { key: 'freee', name: 'freee', kind: 'contacts' },
  { key: 'moneyforward', name: 'Money Forward', kind: 'generic' },
  { key: 'misoca', name: 'Misoca', kind: 'generic' },
  { key: 'board', name: 'board', kind: 'generic' },
];

/**
 * The apps of each country in the order of its comparison table (the market
 * file's brands; a test keeps the two in step). Liechtenstein reuses the Swiss list.
 */
export const COUNTRY_APPS: Readonly<Record<string, readonly string[]>> = {
  GB: ['xero', 'quickbooks', 'freeagent', 'freshbooks', 'zoho-invoice'],
  IE: ['sage', 'quickbooks', 'xero', 'bigredcloud'],
  US: ['quickbooks', 'freshbooks', 'wave', 'zoho-invoice', 'invoice-ninja'],
  CA: ['quickbooks', 'freshbooks', 'wave', 'xero', 'zoho-invoice'],
  AU: ['xero', 'myob', 'quickbooks', 'zoho-invoice'],
  NZ: ['xero', 'myob', 'hnry'],
  SE: ['fortnox', 'spiris', 'bokio', 'zervant'],
  DK: ['dinero', 'e-conomic', 'billy'],
  FI: ['zervant', 'holvi', 'procountor-solo'],
  EE: ['merit-aktiva', 'simplbooks', 'smartaccounts'],
  LV: ['pats-lv', 'jumis', 'invoice123'],
  LT: ['saskaita123', 'invoice-lt', 'saskaita-plius'],
  CY: ['epsilon-smart', 'xero', 'quickbooks', 'zoho-invoice'],
  MT: ['xero', 'quickbooks', 'zoho-invoice'],
  HK: ['xero', 'quickbooks', 'zoho-invoice'],
  SG: ['xero', 'quickbooks', 'zoho-books'],
  JP: ['freee', 'moneyforward', 'misoca', 'board'],
  DE: ['lexware-office', 'sevdesk', 'papierkram', 'fastbill'],
  AT: ['sevdesk', 'freefinance', 'prosaldo', 'sumup-rechnungen'],
  CH: ['bexio', 'smallinvoice', 'abaninja'],
  LI: ['bexio', 'smallinvoice', 'abaninja'],
  LU: ['billit', 'banqup', 'odoo'],
  NL: ['moneybird', 'jortt', 'rompslomp', 'e-boekhouden'],
};

const byKey = new Map(IMPORT_APPS.map((app) => [app.key, app]));

export const importApp = (key: string | null | undefined): ImportApp | undefined => (key ? byKey.get(key) : undefined);

/**
 * Every app, the company's own country's first (in that country's table
 * order), then the rest alphabetically. `home` is the number of leading
 * ones that belong to the country.
 */
export function importAppsFor(country: string): { apps: ImportApp[]; home: number } {
  const keys = COUNTRY_APPS[country.toUpperCase()] ?? [];
  const local = keys.map((key) => byKey.get(key)!);
  const rest = IMPORT_APPS.filter((app) => !keys.includes(app.key)).sort((a, b) => a.name.localeCompare(b.name, 'en'));
  return { apps: [...local, ...rest], home: local.length };
}

/** The country's first few apps by name, for the settings hub subtitle. */
export function topImportAppNames(country: string, max = 3): string[] {
  return (COUNTRY_APPS[country.toUpperCase()] ?? []).slice(0, max).map((key) => byKey.get(key)!.name);
}
