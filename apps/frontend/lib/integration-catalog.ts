/**
 * What Settings → Integrace a API → Aplikace lists: only services the code
 * really talks to, each with the page where it is set up. Texts live in
 * `settings.integrationsHub.apps.items.<id>` (one-line description and the
 * connect steps). `countries` are the markets the service is made for; the
 * company's own ones come first. Items without countries work anywhere.
 */

export type CatalogGroup = 'assistants' | 'banks' | 'payments' | 'sales' | 'notifications' | 'data';

export interface CatalogItem {
  id: string;
  /** Product names, shown as is (never translated). */
  names: string[];
  group: CatalogGroup;
  /** Where it is connected. A `#hash` points to the part of the page. */
  href: string;
  countries?: string[];
}

/** Runtime switches the server decides; an item behind one is hidden or marked as coming. */
export interface CatalogAvailability {
  psd2: boolean;
  /** Countries Enable Banking reaches from this server. */
  psd2Countries: string[];
  marketplaces: { allegro: boolean; kaufland: boolean; emag: boolean };
  /** CHAT_BOTS_LIVE: the bots answer. Off means "coming". */
  chatBots: boolean;
}

export const CATALOG: CatalogItem[] = [
  { id: 'assistant', names: ['Claude', 'Cursor', 'MCP'], group: 'assistants', href: '/settings/integrations/assistant' },
  { id: 'fio', names: ['Fio banka'], group: 'banks', href: '/bank', countries: ['CZ', 'SK'] },
  { id: 'psd2', names: ['Enable Banking (PSD2)'], group: 'banks', href: '/bank' },
  { id: 'bankStatements', names: ['CSV', 'ABO/GPC', 'CAMT.053', 'MT940'], group: 'banks', href: '/bank' },
  { id: 'stripe', names: ['Stripe'], group: 'payments', href: '/settings/payment-methods' },
  { id: 'paypal', names: ['PayPal'], group: 'payments', href: '/bank' },
  { id: 'allegro', names: ['Allegro'], group: 'sales', href: '/settings/marketplaces', countries: ['PL', 'CZ', 'SK'] },
  { id: 'kaufland', names: ['Kaufland'], group: 'sales', href: '/settings/marketplaces', countries: ['CZ', 'SK', 'DE', 'PL', 'AT', 'FR', 'IT', 'ES', 'NL'] },
  { id: 'emag', names: ['eMAG'], group: 'sales', href: '/settings/marketplaces', countries: ['RO', 'HU', 'BG'] },
  { id: 'payouts', names: ['Tebex', 'BuiltByBit', 'Paddle', 'Gumroad', 'Polar', 'FastSpring', 'Google Play', 'App Store'], group: 'sales', href: '/settings/payout-imports' },
  { id: 'creatorPayouts', names: ['Herohero', 'Forendors'], group: 'sales', href: '/settings/payout-imports', countries: ['CZ', 'SK'] },
  { id: 'shopApps', names: ['OAuth', 'REST API'], group: 'sales', href: '/developers' },
  { id: 'calendar', names: ['Google Calendar', 'Outlook', 'Apple Calendar', 'RSS'], group: 'notifications', href: '/settings/integrations#calendar' },
  { id: 'chat', names: ['Discord', 'Slack'], group: 'notifications', href: '/settings/integrations/webhooks' },
  { id: 'chatBots', names: ['Telegram', 'WhatsApp'], group: 'notifications', href: '/settings/channels' },
  { id: 'accounting', names: ['POHODA', 'Money S3'], group: 'data', href: '/settings/exports', countries: ['CZ', 'SK'] },
  { id: 'backup', names: ['Google Drive', 'SFTP'], group: 'data', href: '/settings/backup' }
];

export interface ShownItem extends CatalogItem {
  /** Behind a switch that is still off: listed, without a connect link. */
  coming: boolean;
  /** Made for the company's country. */
  home: boolean;
}

/**
 * The list for one company: items the server cannot offer are dropped (a
 * marketplace without app credentials, PSD2 without Enable Banking or not in
 * this country), the bots are "coming" until they answer, and the order is
 * home-country items, then those that work anywhere, then other markets.
 * Within each band the catalogue order stays.
 */
export function catalogFor(country: string, available: CatalogAvailability): ShownItem[] {
  const shown: ShownItem[] = [];
  for (const item of CATALOG) {
    if ((item.id === 'allegro' || item.id === 'kaufland' || item.id === 'emag') && !available.marketplaces[item.id]) continue;
    if (item.id === 'psd2' && (!available.psd2 || !available.psd2Countries.includes(country))) continue;
    shown.push({ ...item, coming: item.id === 'chatBots' && !available.chatBots, home: item.countries?.includes(country) ?? false });
  }
  const band = (i: ShownItem) => (i.home ? 0 : i.countries ? 2 : 1);
  return shown.map((item, index) => ({ item, index })).sort((a, b) => band(a.item) - band(b.item) || a.index - b.index).map(({ item }) => item);
}

/** Marketplaces of the company's country first, then the others, in catalogue order. */
export function marketplaceOrder<T extends string>(ids: T[], country: string): T[] {
  const home = (id: T) => (CATALOG.find((i) => i.id === id)?.countries?.includes(country) ? 0 : 1);
  return ids.map((id, index) => ({ id, index })).sort((a, b) => home(a.id) - home(b.id) || a.index - b.index).map(({ id }) => id);
}
