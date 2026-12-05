import type { ChangelogKind } from '@/lib/changelog';

/** Languages an entry can be written in (the backend's CHANGELOG_LOCALES, the 13 UI languages). */
export const CHANGELOG_LOCALES = ['cs', 'sk', 'en', 'de', 'pl', 'uk', 'hu', 'ro', 'fr', 'es', 'it', 'nl', 'pt'] as const;

/** A row of `GET /v1/admin/changelog`. */
export interface AdminChangelogListItem {
  id: string;
  seriesKey: string;
  locale: string;
  slug: string;
  title: string;
  kind: ChangelogKind;
  published: boolean;
  publishedAt: string | null;
  announcedAt: string | null;
  updatedAt: string;
}

/** `GET /v1/admin/changelog/:id`. */
export interface AdminChangelogEntry extends AdminChangelogListItem {
  body: string;
  createdAt: string;
}

/** The backend's changelogEntrySchema (snake_case keys). */
export interface AdminChangelogInput {
  locale: string;
  slug: string;
  series_key?: string;
  title: string;
  body: string;
  kind: ChangelogKind;
  published_at?: string | null;
}
