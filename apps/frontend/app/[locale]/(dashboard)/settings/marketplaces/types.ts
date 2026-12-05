export type MarketplaceId = 'allegro' | 'kaufland' | 'emag';
export const MARKETPLACE_IDS: MarketplaceId[] = ['allegro', 'kaufland', 'emag'];
export const MARKETPLACE_NAMES: Record<MarketplaceId, string> = { allegro: 'Allegro', kaufland: 'Kaufland', emag: 'eMAG' };

/** Storefronts the Kaufland Seller API knows; empty means all of the seller's. */
export const KAUFLAND_STOREFRONTS = ['cz', 'sk', 'de', 'pl', 'at', 'fr', 'it', 'es', 'nl'] as const;
export const EMAG_REGIONS = ['ro', 'hu', 'bg'] as const;

export interface MarketplaceConnection {
  id: string;
  marketplace: MarketplaceId;
  label: string | null;
  sandbox: boolean;
  region: string | null;
  status: 'pending' | 'active' | 'error';
  externalAccountId: string | null;
  enabled: boolean;
  autoIssue: boolean;
  autoIssueDailyCap: number;
  ossEnabled: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
  createdAt: string;
}

/** `GET /api/v1/marketplaces`: which marketplaces this server has app credentials for, and the company's connections. */
export interface MarketplacesOverview {
  available: Record<MarketplaceId, boolean> & { allegroSandbox: boolean };
  emagEgressIp: string | null;
  connections: MarketplaceConnection[];
}

export interface MarketplaceOrderRow {
  id: string;
  externalOrderId: string;
  invoiceId: string | null;
  invoiceNumber: string | null;
  invoiceStatus: string | null;
  outcome: 'drafted' | 'issued' | 'skipped' | 'failed';
  reviewReasons: string[];
  autoIssueNote: string | null;
  uploadStatus: 'not_needed' | 'pending' | 'uploaded' | 'failed' | 'unsupported';
  uploadError: string | null;
  orderTotal: string | null;
  currency: string | null;
  createdAt: string;
}

export interface SyncSummary {
  drafted: number;
  issued: number;
  skipped: number;
  failed: number;
  uploaded: number;
}
