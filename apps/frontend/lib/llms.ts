import { FULL_LOCALES, INDEXED_LOCALES } from '@/i18n/locales';
import { routing } from '@/i18n/routing';
import { brandsFor, comparedPages } from '@/lib/competitors';
import { FEATURE_PAGES } from '@/lib/feature-pages';
import { GLOSSARY } from '@/lib/glossary';
import { glossaryText } from '@/lib/glossary-content';
import { DOCUMENT_LANGUAGES } from '@faktur/cz-compliance';
import { addonFaqParams, BANK_TRANSFER_SURCHARGE_PERCENT, COMPARISON, formatPlanPrice, PLANS, type PlanCurrency } from '@/lib/plans';
import type { PriceTier } from '@/lib/plan-currencies';
import { homeFaqTexts } from '@/lib/marketing-facts';
import { marketingFromPrice, pricingCaps, pricingCountries } from '@/lib/pricing-caps';
import { guestFaqVariant } from '@/lib/guest-faq';
import { compareRowApplies, planLines, planPrice, type PricingCurrency } from '@/lib/pricing-country';
import { CALCULATORS, GUIDES, GUIDES_HUB_LOCALES } from '@/lib/public-tools';
import { CRYPTO_TAX_SLUG, cryptoCountryPath, liveCryptoCountries } from '@/lib/crypto-tax';
import { countryName, sortCountries } from '@/lib/tool-countries';
import { landingCountries, openPackCountries } from '@/lib/open-countries';
import { REFERRAL_REWARDS } from '@/lib/referral';
import { SITE_NAME, SITE_URL } from '@/lib/site';
import { chatBotsLive, withChatVariants } from '@/lib/chat-bots';
import { staticSitemapPages } from '@/app/sitemap';
import cs from '@/messages/cs.json';
import en from '@/messages/en.json';
import sk from '@/messages/sk.json';

/**
 * llms.txt and llms-full.txt (https://llmstxt.org): plain-text maps of the
 * public site for language-model readers. Everything that changes (prices,
 * features, calculators, guides, compared brands, FAQ answers) is read from
 * the same registries and messages the pages use, so the files can't drift
 * from the site. Any page added to the sitemap's static entries and not
 * described below still shows up under "More pages".
 */

type Text = { name: string; description: string };
type Faq = { q: string; a: string }[];
type Messages = typeof en;

// sk has its own compare and calculator lists, so its JSON type only roughly matches en's.
const CATALOGS: Record<string, Messages> = { cs: cs as Messages, sk: sk as unknown as Messages, en };
/** A locale's messages with the bot copy resolved the way the pages resolve it (CHAT_BOTS_LIVE, runtime). */
const messagesFor = (locale: string): Messages => withChatVariants(CATALOGS[locale]!, chatBotsLive());
const LANGUAGE_NAMES: Record<string, string> = {
  cs: 'Czech', sk: 'Slovak', en: 'English', de: 'German', pl: 'Polish', uk: 'Ukrainian', hu: 'Hungarian',
  ro: 'Romanian', fr: 'French', es: 'Spanish', it: 'Italian', nl: 'Dutch', pt: 'Portuguese'
};

const url = (locale: string, path: string) => `${SITE_URL}/${locale}${path === '/' ? '' : path}`;
/** The page's first published locale, preferring the default one. */
const homeLocale = (locales: readonly string[]) => (locales.includes(routing.defaultLocale) ? routing.defaultLocale : locales[0]!);
/** Where English copy links to: the English page when there is one, so text and page match. */
const enLocale = (locales: readonly string[]) => (locales.includes('en') ? 'en' : homeLocale(locales));
const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));

function price(currency: PlanCurrency, value: number) {
  return formatPlanPrice(value, currency, 'en');
}

// The plan lines and table rows as a Czech company sees them, the default of the main locale;
// /pricing itself switches them per country.
const CZ_CAPS = pricingCaps('CZ');

/**
 * The country price lists outside the EU/EEA, while they are on
 * (PLAN_COUNTRY_TIERS, read at request time like checkout), for the open
 * countries off the base list, so the prices above are not read as
 * everyone's. One line per list and currency.
 */
function countryTierLines(): string[] {
  const plans = en.pricing.plans as Record<string, { name: string }>;
  const groups = new Map<string, { tier: string; currency: string; names: string[] }>();
  for (const code of openPackCountries()) {
    const caps = pricingCaps(code);
    if (caps.tier === 'base' || !caps.locked) continue;
    const key = `${caps.tier} ${caps.locked}`;
    const group = groups.get(key) ?? { tier: caps.tier, currency: caps.locked, names: [] };
    group.names.push(countryName(code, 'en'));
    groups.set(key, group);
  }
  return [...groups.values()].map(({ tier, currency, names }) => {
    const list = (['start', 'plus', 'business'] as const)
      .map((k) => {
        const p = planPrice(PLANS.find((plan) => plan.key === k)!, currency as PricingCurrency, tier as PriceTier);
        return `${plans[k]!.name} ${formatPlanPrice(p.yearly, currency, 'en')} (${formatPlanPrice(p.monthly, currency, 'en')} billed monthly)`;
      })
      .join(', ');
    const where = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
    return `- Companies in ${where} pay a ${tier === 'high' ? 'higher' : 'lower'} price in ${currency}, a month billed yearly: ${list}.`;
  });
}

function pricingLines(): string[] {
  const plans = en.pricing.plans as Record<string, { name: string; tagline: string; features: Record<string, string> }>;
  return [
    ...PLANS.map((p) => {
      const copy = plans[p.key]!;
      const cost =
        p.price.CZK.monthly === 0
          ? 'free, no time limit'
          : `${price('CZK', p.price.CZK.yearly)} / ${price('EUR', p.price.EUR.yearly)} a month billed yearly, ${price('CZK', p.price.CZK.monthly)} / ${price('EUR', p.price.EUR.monthly)} billed monthly`;
      return `- ${copy.name} (${copy.tagline}): ${cost}. ${planLines(p.key, CZ_CAPS).map((id) => copy.features[id]).filter(Boolean).join('; ')}.`;
    }),
    ...countryTierLines(),
    '',
    `Prices exclude VAT. Card subscriptions can be cancelled any time. Paying by bank transfer against a proforma costs ${BANK_TRANSFER_SURCHARGE_PERCENT} % more and is in CZK only. The plan lines above are for a Czech company; elsewhere the Czech and Slovak tax tools are left out and the country's own tax calendar and e-invoice formats are listed instead. ${en.pricing.limitsNote} ${en.pricing.aiCreditNote}`
  ];
}

function featureLines(locale: string, detailed: boolean): string[] {
  const items = messagesFor(locale).featurePages.items as Record<string, Text & { lead?: string; points?: unknown }>;
  return FEATURE_PAGES.flatMap((f) => {
    const text = items[f.key]!;
    const line = `- [${text.name}](${url(locale, `/features/${f.slug}`)}): ${text.description}`;
    if (!detailed) return [line];
    const points = Array.isArray(text.points) ? (text.points as (string | { title?: string; body?: string })[]) : [];
    return [
      line,
      ...(text.lead ? [`  ${text.lead}`] : []),
      ...points.map((p) => `  - ${typeof p === 'string' ? p : [p.title, p.body].filter(Boolean).join(': ')}`)
    ];
  });
}

function toolLines(): string[] {
  const calc = en.tools.calculators.items as Record<string, Text>;
  const guide = en.tools.guides.items as Record<string, Text>;
  return [
    `- [Calculators](${url('en', '/calculators')}): free, no sign-up`,
    ...CALCULATORS.map((c) => `  - [${calc[c.key]!.name}](${url(enLocale(c.locales), `/calculators/${c.slug}`)}): ${calc[c.key]!.description}`),
    `- [Guides](${url(enLocale(GUIDES_HUB_LOCALES), '/guides')})`,
    ...GUIDES.flatMap((g) => [
      `  - [${guide[g.key]!.name}](${url(enLocale(g.locales), `/guides/${g.slug}`)}): ${guide[g.key]!.description}`,
      // Every crypto country page is written and indexed in English.
      ...(g.slug === CRYPTO_TAX_SLUG ? liveCryptoCountries('en').map((c) => `    - [Crypto tax in ${countryName(c.code, 'en')}](${url('en', cryptoCountryPath(c.code))})`) : [])
    ]),
    `- [Glossary](${url(routing.defaultLocale, '/glossary')}): Czech and Slovak invoicing and VAT terms, each with a definition, an example and the law`,
    ...GLOSSARY.map((term) => {
      const text = glossaryText('en', term.slug)!;
      return `  - [${text.term}](${url(term.market === 'sk' ? 'sk' : routing.defaultLocale, `/glossary/${term.slug}`)}): ${text.definition}`;
    })
  ];
}

function compareLines(): string[] {
  return [
    `- [Comparison with other invoicing apps](${url(routing.defaultLocale, '/compare')}): features and prices side by side, with the date they were checked`,
    ...comparedPages().map(({ key, locales }) => {
      const l = homeLocale(locales);
      const name = brandsFor(l).find((b) => b.key === key)?.name ?? key;
      return `  - [${SITE_NAME} vs ${name}](${url(l, `/compare/${key}`)})`;
    })
  ];
}

const MAIN_PAGES: [path: string, label: string][] = [
  ['/', 'Home: what the product does, how it works, FAQ'],
  ['/pricing', 'Pricing: plans, plan comparison table, pricing FAQ'],
  ['/create-invoice', 'Invoice without sign-up: free one-off PDF invoice with QR payment code, nothing stored'],
  ['/dictate-invoice', 'Dictate an invoice: say who and what you are invoicing, the guest form fills itself in, no sign-up'],
  ['/demo', 'Demo: try the app with sample data, no account'],
  ['/features', 'Features: one page per feature'],
  ['/for-accountants', 'For accountants: free access to clients’ companies, exports for accounting software'],
  ['/about', 'About: who it is for and why it exists'],
  ['/invoicing', 'Invoicing by municipality: Czech and Slovak towns']
];

function described(): Set<string> {
  return new Set([
    ...MAIN_PAGES.map(([p]) => p),
    '/compare',
    ...comparedPages().map((b) => `/compare/${b.key}`),
    ...FEATURE_PAGES.map((f) => `/features/${f.slug}`),
    '/calculators',
    ...CALCULATORS.map((c) => `/calculators/${c.slug}`),
    '/guides',
    ...GUIDES.map((g) => `/guides/${g.slug}`),
    ...liveCryptoCountries('en').map((c) => cryptoCountryPath(c.code)),
    '/glossary',
    ...GLOSSARY.map((t) => `/glossary/${t.slug}`)
  ]);
}

function morePages(): string[] {
  const known = described();
  return staticSitemapPages()
    .filter((p) => !known.has(p.path))
    .map((p) => `- ${url(homeLocale(p.locales), p.path)}`);
}

/** "A, B and C". */
const listEn = (items: string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

// The open countries come from EXTRA_COUNTRIES at request time, like the
// sitemap, so the text never names a country the deployment does not serve.
const summary = () => {
  const more = openPackCountries().length;
  const open = more ? ` and is open to companies from ${more} more ${more === 1 ? 'country' : 'countries'}` : '';
  return `> ${SITE_NAME} is an online invoicing app for freelancers (OSVČ in Czechia, SZČO in Slovakia) and small companies. It started in the Czech Republic and Slovakia${open}. It has a free plan with no time limit, and works in Czech, Slovak and English.`;
};

const marketsFact = () => {
  const packs = sortCountries(openPackCountries(), 'en').map((c) => countryName(c, 'en'));
  return packs.length
    ? `Markets: Czech Republic and Slovakia, plus ${listEn(packs)}. Invoices use the tax IDs, VAT rates and tax calendar of the company’s country.`
    : 'Markets: Czech Republic and Slovakia.';
};

const facts = () => [
  'Who it is for: sole traders and small companies, VAT payers and non-payers alike, and their accountants.',
  marketsFact(),
  'Customers are looked up in the Czech ARES and Slovak RPO registers and checked in EU VIES.',
  'Invoices carry a QR payment code: QR Platba (SPAYD) for Czech accounts, PAY by square for Slovak IBANs.',
  `Documents: invoices, proforma invoices, credit notes and quotes, in any of ${DOCUMENT_LANGUAGES.length} languages, in foreign currencies at the official rates of the company’s country (ČNB in Czechia, the ECB in the euro area, and lists such as HMRC, Riksbank, NBP or ESTV elsewhere; an ECB cross rate where a country has none).`,
  'Exports: UBL e-invoices (Peppol BIS 3.0), XRechnung for German companies and CSV. Czech and Slovak companies also get ISDOC and exports for Pohoda and Money S3. Sending over the Peppol network for the Slovak e-invoicing mandate from 2027 is in progress.',
  'Drafts are checked before sending for the details the law requires: Czech and Slovak VAT and commercial law, or the invoice rules of the company’s country.',
  chatBotsLive()
    ? 'AI: an invoice can be drafted from a voice or text message (Telegram, WhatsApp) and receipts read from a photo. Plans include AI credits, or you can use your own AI key without limits.'
    : 'AI: an invoice can be dictated or typed in the app, and AI prepares a draft that you check and issue yourself; receipts are read from a photo. Plans include AI credits, or you can use your own AI key without limits.',
  'Payments: bank payment matching, Fio bank sync, PayPal sync, reminders, partial payments, a client portal and card payments on invoices (Plus and up).',
  'Tax: VAT threshold tracking, a tax calendar, income tax figures, and on Plus the VAT return, control statement and EC sales list (EPO in Czechia, eDane in Slovakia). Companies in the UK, Ireland, Australia, New Zealand, Canada and Singapore see the box figures for their VAT or GST return.',
  `Accountants: from the Start plan, one accountant gets access to a client's company free of charge.`,
  `Guest invoice: ${url(routing.defaultLocale, '/create-invoice')} creates a PDF invoice with no sign-up and stores nothing.`
].map((f) => `- ${f}`);

/** The short map: facts, prices, and links to every public page. */
export function buildLlmsTxt(): string {
  const l = routing.defaultLocale;
  return [
    `# ${SITE_NAME}`,
    '',
    summary(),
    '',
    ...facts(),
    '',
    `## Pricing`,
    '',
    ...pricingLines(),
    '',
    '## Main pages',
    '',
    ...MAIN_PAGES.map(([path, label]) => `- [${label.split(':')[0]}](${url(l, path)}):${label.split(':').slice(1).join(':')}`),
    '',
    '## Features',
    '',
    ...featureLines('en', false),
    '',
    '## Free tools and guides',
    '',
    ...toolLines(),
    '',
    '## Comparisons',
    '',
    ...compareLines(),
    ...section(
      'Invoicing by country',
      landingCountries().length
        ? [
            `- [All countries, by region](${url('en', '/invoicing-in')})`,
            ...sortCountries(landingCountries(), 'en').map((c) => `- [Invoicing in ${countryName(c, 'en')}](${url('en', `/invoicing-in/${c.toLowerCase()}`)})`)
          ]
        : []
    ),
    ...section('More pages', morePages()),
    '',
    '## Languages',
    '',
    ...INDEXED_LOCALES.map((loc) => `- ${LANGUAGE_NAMES[loc] ?? loc}: ${url(loc, '/')}`),
    '',
    ...commonQuestions(),
    `## Optional`,
    '',
    `- [Full version](${SITE_URL}/llms-full.txt): feature details, the plan comparison table and FAQs in Czech, Slovak and English`,
    ''
  ].join('\n');
}

/**
 * The homepage FAQ in English, word for word: the most common questions
 * with the answers the site itself gives. The same entries as the "/" block
 * of llms-full.txt, so the two files can't disagree.
 */
function commonQuestions(): string[] {
  return ['## Common questions', '', ...homeFaq('en').flatMap(({ q, a }) => [`Q: ${q}`, `A: ${a}`, ''])];
}

function section(title: string, lines: string[]): string[] {
  return lines.length ? ['', `## ${title}`, '', ...lines] : [];
}

function comparisonTable(): string[] {
  const c = en.pricing.compare;
  const rows = c.rows as Record<string, string>;
  const cells = c.cell as Record<string, string>;
  const groups = c.groups as Record<string, string>;
  const names = PLANS.map((p) => (en.pricing.plans as Record<string, { name: string }>)[p.key]!.name);
  const cell = (v: boolean | number | string) => (v === true ? 'yes' : v === false ? '–' : typeof v === 'number' ? v.toLocaleString('en') : (cells[v] ?? v));
  return [
    `| Feature | ${names.join(' | ')} |`,
    `|---|${names.map(() => '---').join('|')}|`,
    ...COMPARISON.flatMap((g) => [
      `| **${groups[g.group] ?? g.group}** |${names.map(() => ' ').join('|')}|`,
      ...g.rows
        .filter(([row]) => compareRowApplies(row, CZ_CAPS))
        .map(([row, values]) => `| ${fill(rows[row] ?? row, { count: DOCUMENT_LANGUAGES.length })} | ${values.map(cell).join(' | ')} |`)
    ])
  ];
}

/** What the FAQ answers quote, filled the way the pages fill them. */
function faqParams(locale: string): Record<string, string | number> {
  const currency: PlanCurrency = locale === 'cs' ? 'CZK' : 'EUR';
  return {
    // The homepage answer quotes this; the same country logic as the page.
    price: marketingFromPrice(locale),
    percent: BANK_TRANSFER_SURCHARGE_PERCENT,
    welcome: REFERRAL_REWARDS.accountant.welcome,
    reward: REFERRAL_REWARDS.accountant.reward,
    ...addonFaqParams(currency, locale)
  };
}

/** The homepage FAQ with its answers filled, for llms.txt's common questions and llms-full.txt. */
export function homeFaq(locale: string): Faq {
  const params = faqParams(locale);
  return homeFaqTexts(locale, messagesFor(locale).marketing.faq.items as unknown as Record<string, { q: string; a?: string }>).map(({ q, a }) => ({ q, a: fill(a, params) }));
}

function faqs(locale: string): string[] {
  const m = messagesFor(locale);
  const params = faqParams(locale);
  const groups: [path: string, faq: Faq][] = [
    ['/', homeFaq(locale)],
    ['/pricing', m.pricing.faq.items as Faq],
    // The variant the page renders by default, the same one its FAQPage data describes.
    ['/create-invoice', m.guestInvoice.faq[guestFaqVariant(pricingCountries(locale).defaultCountry)] as Faq],
    ['/for-accountants', m.accountants.faq as Faq]
  ];
  return groups.flatMap(([path, faq]) => [
    '',
    `### ${url(locale, path)}`,
    '',
    ...faq.flatMap(({ q, a }) => [`Q: ${q}`, `A: ${fill(a, params)}`, ''])
  ]);
}

/** The long version: everything in llms.txt plus feature details, the plan table and the FAQs in every language. */
export function buildLlmsFullTxt(): string {
  return [
    // The English homepage FAQ follows under "FAQ in English", so the short file's copy of it goes too.
    buildLlmsTxt().replace(/\n## Common questions\n[\s\S]*$/, ''),
    '## Plan comparison',
    '',
    ...comparisonTable(),
    '',
    '## Feature details',
    '',
    ...featureLines('en', true),
    '',
    // FAQs only in the languages with their own complete catalog; elsewhere the page shows English text.
    ...FULL_LOCALES.filter((loc) => INDEXED_LOCALES.includes(loc)).flatMap((loc) => [`## FAQ in ${LANGUAGE_NAMES[loc] ?? loc}`, ...faqs(loc)]),
    ''
  ].join('\n');
}
