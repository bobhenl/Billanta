import type { AbstractIntlMessages } from 'next-intl';

/**
 * Which message namespaces go to the browser. `NextIntlClientProvider`
 * serialises whatever it gets into every page's HTML, and the full catalog
 * is about 300 kB per locale, most of it long copy that only server
 * components read (`getTranslations`). Shipping all of it made every public
 * page several hundred kB heavier.
 *
 * These are deny lists on purpose: a new namespace reaches the client by
 * default. When a client component (`useTranslations`) starts using one of
 * the namespaces below, take it off the list.
 */

/** Read only by server components; never sent to the browser. */
export const SERVER_ONLY = [
  'legal',
  'featurePages',
  'featureCountry',
  'municipalityPages',
  'comparePage',
  'pricing',
  'accountants',
  'about',
  'partnerSegments',
  'learnPages',
  'embeds',
  'paymentReminders',
  'coworkingPoster',
  'securityPage',
  'switchPage',
  'posters',
  'adminPosters',
  'schools',
  'schoolLessons',
  'businessDirectory',
  'creators',
  'events',
  'glossaryPages',
  'contact',
  'blog',
  'clientPortal',
  'partners',
  'developers',
  'og',
  'changelog',
  'countryHub',
  'usSalesTax',
  'countryLanding',
  'returnSummary'
];

/** Used only by client components of the signed-in app; the dashboard layout adds them. */
const DASHBOARD_ONLY = [
  'settings',
  'doc',
  'invoiceForm',
  'bank',
  'contacts',
  'dashboard',
  'invoices',
  'expenses',
  'reports',
  'netIncome',
  'planLimits',
  'palette',
  'time',
  'templates',
  'bulk',
  'glossary',
  'welcome',
  'offline',
  'promo',
  'adminOAuthClients',
  'adminPromoCodes'
,
  'classroom',
  'adminClassroom',
  'vault',
  'bankRules',
  'accountantDirectory',
  'paymentAudit',
  'audit',
  'adminBlog',
  'adminNewsletter',
  'adminAccountants',
  'billing',
  'taxReturn',
  'whatsNew',
  'adminChangelog',
  'adminFeedback',
  'adminSiteBanner',
  'emailVerify',
  'nationalEInvoice',
  'adminInsights',
  'accounting'
];

function omit(messages: AbstractIntlMessages, namespaces: string[]): AbstractIntlMessages {
  const out = { ...messages };
  for (const ns of namespaces) delete out[ns];
  return out;
}

type Tree = Record<string, unknown>;

/**
 * Calculators and guides whose whole subtree a public client component
 * reads (`useTranslations('tools.calculators.items.<key>')` and the like).
 * Every other item keeps only its `name` (the search box lists them). The
 * rest of `tools` is long article copy for server components: about 70 kB
 * per locale that went into every page's HTML (Dec 2026).
 */
const CLIENT_CALCULATORS = [
  'companyLookup',
  'dueDate',
  'flatTax',
  'fx',
  'iban',
  'invoiceRequirements',
  'isdocViewer',
  'qrPayment',
  'taxCalendar',
  'vat',
  'vatReliability'
];
const CLIENT_GUIDES = ['vatFiling'];

function pickItems(section: unknown, whole: string[], partial: Record<string, string[]> = {}): unknown {
  if (!section || typeof section !== 'object') return section;
  const items = (section as Tree).items as Record<string, Tree> | undefined;
  if (!items) return section;
  const out: Record<string, Tree> = {};
  for (const [key, item] of Object.entries(items)) {
    if (whole.includes(key)) {
      out[key] = item;
      continue;
    }
    const kept: Tree = { name: item.name };
    for (const sub of partial[key] ?? []) kept[sub] = item[sub];
    out[key] = kept;
  }
  return { ...(section as Tree), items: out };
}

function trimTools(messages: AbstractIntlMessages): AbstractIntlMessages {
  const tools = messages.tools as Tree | undefined;
  if (!tools) return messages;
  return {
    ...messages,
    tools: {
      ...tools,
      calculators: pickItems(tools.calculators, CLIENT_CALCULATORS),
      guides: pickItems(tools.guides, CLIENT_GUIDES, { skEinvoicing: ['check'] })
    } as AbstractIntlMessages
  };
}

/**
 * The parts of SERVER_ONLY namespaces that client components do read: the
 * country notes and the per-country comparison of /compare, the homepage
 * and /pricing switch with the visitor's country in the browser
 * (components/compare-country-scope.tsx, components/market-comparison.tsx),
 * and the notes for a teacher or reader from another country
 * (components/schools-abroad.tsx, components/schools-country-note.tsx,
 * components/blog-list.tsx). lib/client-messages.test.ts fails when a client
 * component reads a key the public provider strips.
 */
const CLIENT_PICKS: Record<string, string[]> = {
  comparePage: ['countryScope', 'market', 'brand', 'feature', 'notStated', 'verified'],
  switchPage: ['countryScope'],
  schools: ['abroad', 'otherCountries', 'otherCountriesLink'],
  schoolLessons: ['abroadNote'],
  blog: ['countries', 'postCountryNote']
};

function addPicks(out: AbstractIntlMessages, messages: AbstractIntlMessages): AbstractIntlMessages {
  for (const [ns, keys] of Object.entries(CLIENT_PICKS)) {
    const source = messages[ns] as Tree | undefined;
    if (!source) continue;
    out[ns] = Object.fromEntries(keys.filter((k) => k in source).map((k) => [k, source[k]])) as AbstractIntlMessages;
  }
  return out;
}

/** For the root layout: public site, auth pages and public token pages. */
export const publicClientMessages = (messages: AbstractIntlMessages) =>
  addPicks(trimTools(omit(messages, [...SERVER_ONLY, ...DASHBOARD_ONLY])), messages);

/** For the dashboard layout, which replaces the root provider's messages. */
export const dashboardClientMessages = (messages: AbstractIntlMessages) => omit(messages, SERVER_ONLY);
