import { countryPack, isLegacyCountry, localized } from '@faktur/cz-compliance';

/** Mirrors NEWSLETTER_TOPICS and the enums in apps/backend/src/newsletter/newsletter.schemas.ts. */
export const NEWSLETTER_TOPICS = ['tax_rates', 'limits', 'deadlines', 'sk_einvoicing', 'einvoicing'] as const;
export type NewsletterTopic = (typeof NEWSLETTER_TOPICS)[number];
/** What the Czech and Slovak forms offer; `einvoicing` is the e-invoicing mandate of a pack country. */
export const LEGACY_NEWSLETTER_TOPICS = ['tax_rates', 'limits', 'deadlines', 'sk_einvoicing'] as const satisfies readonly NewsletterTopic[];
/** CZ, SK or an open pack country (the backend checks it against EXTRA_COUNTRIES). */
export type NewsletterCountry = string;

/**
 * A topic as the settings card shows it for one country. `tax` is the
 * pack's own name of the tax (MwSt., GST, TVA…), `pack` says the label is
 * worded for a pack country rather than the Czech / Slovak one.
 */
export interface NewsletterTopicOption {
  topic: NewsletterTopic;
  pack: boolean;
  tax?: string;
}

/**
 * The topics that make sense for a subscriber's country. CZ and SK keep the
 * list they always had. A pack country gets its tax rates under its own tax
 * name, thresholds only when the pack has a registration or small-business
 * threshold, deadlines only when the pack has a tax calendar, and its own
 * e-invoicing mandate instead of the Slovak 2027 one.
 */
export function newsletterTopicsFor(country: string, lang: string): NewsletterTopicOption[] {
  if (isLegacyCountry(country)) return LEGACY_NEWSLETTER_TOPICS.map((topic) => ({ topic, pack: false }));
  const pack = countryPack(country);
  const out: NewsletterTopicOption[] = [];
  const tax = pack && pack.indirectTax.kind !== 'none' ? localized(pack.indirectTax.name, lang) : undefined;
  if (tax) out.push({ topic: 'tax_rates', pack: true, tax });
  if (tax && (pack?.indirectTax.smallBusiness || pack?.indirectTax.registrationThreshold)) out.push({ topic: 'limits', pack: true, tax });
  if (pack?.deadlines) out.push({ topic: 'deadlines', pack: true });
  if (pack?.einvoicing.length) out.push({ topic: 'einvoicing', pack: true });
  // The backend needs at least one topic; a country without any of the above still hears about deadlines.
  return out.length ? out : [{ topic: 'deadlines', pack: true }];
}

/** The chosen topics narrowed to what the country offers; all of them when nothing chosen is left. */
export function topicsForCountry(chosen: readonly NewsletterTopic[], options: readonly NewsletterTopicOption[]): NewsletterTopic[] {
  const offered = options.map((o) => o.topic);
  const kept = chosen.filter((x) => offered.includes(x));
  return kept.length ? kept : offered;
}
export type NewsletterSource = 'blog' | 'guides' | 'calculators' | 'sk_einvoicing' | 'settings' | 'other';

/** 43 base64url characters (32 random bytes); anything else never reaches the backend. */
export const NEWSLETTER_CONFIRM_TOKEN = /^[A-Za-z0-9_-]{43}$/;

export const isNewsletterTopic = (x: unknown): x is NewsletterTopic =>
  typeof x === 'string' && (NEWSLETTER_TOPICS as readonly string[]).includes(x);
