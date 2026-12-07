/**
 * Simplified income-tax regimes of pack countries outside CZ/SK, for the
 * public calculators. Only regimes with a real flat or lump-sum rule are
 * here, and every figure cites the official page it was read from on
 * `checked`. The Czech paušální daň and the Slovak paušálne výdavky have
 * their own modules.
 *
 * Left out on purpose (2026-12-06):
 *  - DE and AT Kleinunternehmer: a VAT exemption, not an income regime
 *    (the VAT threshold lives in the packs' `indirectTax.smallBusiness`).
 *  - HU átalányadó: the cost ratio depends on activity and the income
 *    limits on the minimum wage; too many branches to show without a
 *    Hungarian adviser checking it.
 *  - RO normă de venit: set per county in local PDFs, no national figure.
 *  - IE, AU, NZ, ES: no flat or lump-sum income regime for sole traders
 *    (ES estimación objetiva is a per-sector module table).
 *
 * The functions are pure; amounts are in the regime's currency, rounded to
 * whole units the way the forms ask for them only where the law says so.
 */
import type { CurrencyCode, Source } from './countries/types.js';

export type SimplifiedRegimeId =
  | 'it-forfettario'
  | 'fr-micro'
  | 'pt-simplificado'
  | 'pl-ryczalt'
  | 'hu-kata'
  | 'ro-micro'
  | 'at-basispauschalierung'
  | 'gb-trading-allowance';

export type RegimeField =
  | { key: string; kind: 'amount' }
  | { key: string; kind: 'select'; options: readonly string[] }
  | { key: string; kind: 'months' }
  | { key: string; kind: 'toggle' };

export type RegimeValues = Record<string, number | string | boolean | undefined>;

export interface RegimeLine {
  /** Message key of the line under the regime's `lines`. */
  key: string;
  amount: number;
  /** Rate or coefficient shown next to the line, as a fraction. */
  rate?: number;
  strong?: boolean;
}

export interface RegimeResult {
  lines: RegimeLine[];
  /** Message keys under the regime's `warnings`. */
  warnings: string[];
}

export interface SimplifiedRegime {
  id: SimplifiedRegimeId;
  country: string;
  currency: CurrencyCode;
  /** Tax year the figures apply to, as printed ('2026', '2026/27'). */
  year: string;
  /** ISO date the figures were last checked against `sources`. */
  checked: string;
  sources: readonly Source[];
  fields: readonly RegimeField[];
  /** Starting values of the form. */
  defaults: RegimeValues;
  compute(values: RegimeValues): RegimeResult;
}

const amount = (v: RegimeValues[string]) => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const round2 = (n: number) => Math.round(n * 100) / 100;
const pick = <T>(table: Record<string, T>, key: RegimeValues[string], fallback: string): T => table[String(key)] ?? table[fallback]!;

/**
 * Italy, regime forfettario (L. 190/2014, art. 1 c. 54–89). Taxable income
 * is revenue × the activity's profitability coefficient (Allegato 4) minus
 * the social contributions paid in the year (c. 64); the substitute tax is
 * 15 %, or 5 % for the start year and the four after it when the c. 65
 * conditions are met. Revenue over €85,000 ends the regime from the next
 * year, over €100,000 in the same year (c. 71).
 */
export const IT_FORFETTARIO_COEFFICIENTS = {
  trade: 0.4,
  streetOther: 0.54,
  intermediaries: 0.62,
  construction: 0.86,
  professional: 0.78,
  other: 0.67,
} as const;

const IT_FORFETTARIO: SimplifiedRegime = {
  id: 'it-forfettario',
  country: 'IT',
  currency: 'EUR',
  year: '2026',
  checked: '2026-12-06',
  sources: [
    { title: 'Legge 23 dicembre 2014, n. 190, art. 1 commi 54–89 (Normattiva)', url: 'https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:legge:2014-12-23;190~art1!vig=2026-06-01' },
    { title: 'Agenzia delle Entrate – Regime forfetario', url: 'https://www.agenziaentrate.gov.it/portale/regime-forfetario-le-regole-2020-/infogen-regime-forfetario-le-regole-2020-' },
    { title: 'Agenzia delle Entrate – Allegato 4, coefficienti di redditività', url: 'https://www.agenziaentrate.gov.it/portale/documents/20143/241208/allegato+4.pdf/d69be7fc-b18a-3c73-bd2e-b0f3c1970218' },
  ],
  fields: [
    { key: 'revenue', kind: 'amount' },
    { key: 'activity', kind: 'select', options: Object.keys(IT_FORFETTARIO_COEFFICIENTS) },
    { key: 'contributions', kind: 'amount' },
    { key: 'startup', kind: 'toggle' },
  ],
  defaults: { revenue: 40000, activity: 'professional', contributions: 0, startup: false },
  compute(v) {
    const revenue = amount(v.revenue);
    const coefficient = pick<number>(IT_FORFETTARIO_COEFFICIENTS, v.activity, 'other');
    const gross = revenue * coefficient;
    const taxable = Math.max(0, gross - amount(v.contributions));
    const rate = v.startup ? 0.05 : 0.15;
    const warnings = revenue > 100000 ? ['exitNow'] : revenue > 85000 ? ['exitNextYear'] : [];
    return {
      lines: [
        { key: 'grossIncome', amount: round2(gross), rate: coefficient },
        { key: 'taxableIncome', amount: round2(taxable) },
        { key: 'tax', amount: round2(taxable * rate), rate, strong: true },
      ],
      warnings,
    };
  },
};

/**
 * France, micro-entrepreneur (CGI art. 50-0 and 102 ter; CSS art. L613-7).
 * Social contributions are a share of turnover. Income tax is either the
 * versement libératoire (a share of turnover, subject to the household
 * income condition) or the progressive scale on turnover after the flat
 * allowance (abattement, at least €305).
 */
export const FR_MICRO_ACTIVITIES = {
  sales: { threshold: 203100, allowance: 0.71, social: 0.123, liberatoire: 0.01 },
  services: { threshold: 83600, allowance: 0.5, social: 0.212, liberatoire: 0.017 },
  liberal: { threshold: 83600, allowance: 0.34, social: 0.256, liberatoire: 0.022 },
  cipav: { threshold: 83600, allowance: 0.34, social: 0.232, liberatoire: 0.022 },
} as const;
const FR_MIN_ALLOWANCE = 305;

const FR_MICRO: SimplifiedRegime = {
  id: 'fr-micro',
  country: 'FR',
  currency: 'EUR',
  year: '2026',
  checked: '2026-12-06',
  sources: [
    { title: 'Service-Public.fr – Régime fiscal de la micro-entreprise', url: 'https://entreprendre.service-public.gouv.fr/vosdroits/F23267' },
    { title: 'Service-Public.fr – Cotisations sociales du micro-entrepreneur', url: 'https://entreprendre.service-public.gouv.fr/vosdroits/F36232' },
  ],
  fields: [
    { key: 'revenue', kind: 'amount' },
    { key: 'activity', kind: 'select', options: Object.keys(FR_MICRO_ACTIVITIES) },
    { key: 'liberatoire', kind: 'toggle' },
  ],
  defaults: { revenue: 40000, activity: 'services', liberatoire: false },
  compute(v) {
    const revenue = amount(v.revenue);
    const a = pick(FR_MICRO_ACTIVITIES, v.activity, 'services');
    const lines: RegimeLine[] = [{ key: 'social', amount: round2(revenue * a.social), rate: a.social }];
    if (v.liberatoire) {
      lines.push({ key: 'liberatoire', amount: round2(revenue * a.liberatoire), rate: a.liberatoire });
      lines.push({ key: 'total', amount: round2(revenue * (a.social + a.liberatoire)), strong: true });
    } else {
      const allowance = Math.min(revenue, Math.max(FR_MIN_ALLOWANCE, revenue * a.allowance));
      lines.push({ key: 'allowance', amount: round2(allowance), rate: a.allowance });
      lines.push({ key: 'taxableIncome', amount: round2(revenue - allowance), strong: true });
    }
    return { lines, warnings: revenue > a.threshold ? ['overThreshold'] : [] };
  },
};

/**
 * Portugal, regime simplificado of category B (CIRS art. 28 and 31). Taxable
 * income is revenue × coefficient (art. 31 n.º 1); the progressive IRS scale
 * then applies to it together with the household's other income. The
 * coefficients 0.75 and 0.35 are cut by 50 % in the start year and by 25 %
 * in the next one when there is no category A or H income (n.º 10–11).
 */
export const PT_COEFFICIENTS = { sales: 0.15, professions: 0.75, services: 0.35 } as const;
const PT_START_CUT: Record<string, number> = { none: 0, first: 0.5, second: 0.25 };

const PT_SIMPLIFICADO: SimplifiedRegime = {
  id: 'pt-simplificado',
  country: 'PT',
  currency: 'EUR',
  year: '2026',
  checked: '2026-12-06',
  sources: [
    { title: 'Código do IRS, artigo 28.º (Portal das Finanças)', url: 'https://info.portaldasfinancas.gov.pt/pt/informacao_fiscal/codigos_tributarios/cirs_rep/Pages/irs28.aspx' },
    { title: 'Código do IRS, artigo 31.º (Portal das Finanças)', url: 'https://info.portaldasfinancas.gov.pt/pt/informacao_fiscal/codigos_tributarios/cirs_rep/Pages/irs31.aspx' },
  ],
  fields: [
    { key: 'revenue', kind: 'amount' },
    { key: 'activity', kind: 'select', options: Object.keys(PT_COEFFICIENTS) },
    { key: 'start', kind: 'select', options: Object.keys(PT_START_CUT) },
  ],
  defaults: { revenue: 30000, activity: 'professions', start: 'none' },
  compute(v) {
    const revenue = amount(v.revenue);
    const base = pick<number>(PT_COEFFICIENTS, v.activity, 'services');
    // The start-up cut does not apply to sales (letter a).
    const cut = v.activity === 'sales' ? 0 : (PT_START_CUT[String(v.start)] ?? 0);
    const coefficient = base * (1 - cut);
    return {
      lines: [{ key: 'taxableIncome', amount: round2(revenue * coefficient), rate: coefficient, strong: true }],
      warnings: revenue > 200000 ? ['overThreshold'] : [],
    };
  },
};

/**
 * Poland, ryczałt od przychodów ewidencjonowanych (ustawa z 20.11.1998,
 * art. 12). Tax is the activity's rate on revenue less the social
 * contributions paid and half of the health contribution paid (art. 11).
 * The health contribution is a flat monthly amount by annual revenue band
 * (2026: up to PLN 60,000 / 300,000 / above). 8.5 % applies up to
 * PLN 100,000 of revenue and 12.5 % above it for rental and similar income.
 */
export const PL_RYCZALT_RATES = ['17', '15', '14', '12', '10', '8.5', '5.5', '3', '2'] as const;
export const PL_HEALTH_2026 = [
  { upTo: 60000, monthly: 498.35 },
  { upTo: 300000, monthly: 830.58 },
  { upTo: Infinity, monthly: 1495.04 },
] as const;
/** €2,000,000 at the NBP rate of the first working day of October 2025. */
const PL_RYCZALT_LIMIT = 8517200;

export function plHealthContribution2026(revenue: number): number {
  return PL_HEALTH_2026.find((b) => revenue <= b.upTo)!.monthly * 12;
}

const PL_RYCZALT: SimplifiedRegime = {
  id: 'pl-ryczalt',
  country: 'PL',
  currency: 'PLN',
  year: '2026',
  checked: '2026-12-06',
  sources: [
    { title: 'podatki.gov.pl – Stawki ryczałtu od przychodów ewidencjonowanych', url: 'https://podatki.gov.pl/podatki-firmowe/pit/stawki-i-limity/stawki-ryczaltu-od-przychodow-ewidencjonowanych-za-lata-poprzednie-firmowy' },
    { title: 'podatki.gov.pl – Limity z działalności gospodarczej', url: 'https://podatki.gov.pl/podatki-firmowe/pit/stawki-i-limity/limity-z-dzialalnosci-gospodarczej-za-lata-poprzednie' },
    { title: 'podatki.gov.pl – Opodatkowanie ryczałtem od przychodów ewidencjonowanych', url: 'https://www.podatki.gov.pl/podatki-firmowe/pit/informacje-podstawowe/co-jest-opodatkowane/opodatkowanie-ryczaltem-od-przychodow-ewidencjonowanych' },
    { title: 'ZUS – Składka na ubezpieczenie zdrowotne w 2026 r.', url: 'https://www.zus.pl/-/informacja-w-sprawie-podstawy-wymiaru-sk%C5%82adki-oraz-kwoty-sk%C5%82adki-na-ubezpieczenie-zdrowotne-w-2026-r.' },
  ],
  fields: [
    { key: 'revenue', kind: 'amount' },
    { key: 'rate', kind: 'select', options: PL_RYCZALT_RATES },
    { key: 'social', kind: 'amount' },
  ],
  defaults: { revenue: 150000, rate: '12', social: 0 },
  compute(v) {
    const revenue = amount(v.revenue);
    const health = plHealthContribution2026(revenue);
    const base = Math.max(0, revenue - amount(v.social) - health / 2);
    const key = PL_RYCZALT_RATES.includes(String(v.rate) as never) ? String(v.rate) : '12';
    let rate = Number(key) / 100;
    if (key === '8.5' && revenue > 100000) {
      // 8.5 % on the first PLN 100,000 of revenue, 12.5 % on the rest, spread over the base pro rata.
      const low = 100000 / revenue;
      rate = 0.085 * low + 0.125 * (1 - low);
    }
    return {
      lines: [
        { key: 'health', amount: round2(health) },
        { key: 'taxBase', amount: round2(base) },
        { key: 'tax', amount: Math.round(base * rate), rate, strong: true },
      ],
      warnings: revenue > PL_RYCZALT_LIMIT ? ['overLimit'] : [],
    };
  },
};

/**
 * Hungary, KATA (2022. évi XIII. törvény). HUF 50,000 for every started
 * month (§ 7 (1)–(2)); revenue above HUF 1.5 million per KATA month
 * (HUF 18 million a full year, § 7 (4)–(5)) is taxed at 40 %. Only for
 * full-time sole traders, and revenue from a business payer (kifizető) ends
 * it (§ 5 (1) g). No new entrants after 30 November 2026 (§ 15/A).
 */
const HU_KATA: SimplifiedRegime = {
  id: 'hu-kata',
  country: 'HU',
  currency: 'HUF',
  year: '2026',
  checked: '2026-12-06',
  sources: [
    { title: '2022. évi XIII. törvény a kisadózó vállalkozások tételes adójáról (Nemzeti Jogszabálytár)', url: 'https://njt.jog.gov.hu/jogszabaly/2022-13-00-00' },
    { title: '2026. évi LXXVI. törvény (from 2027)', url: 'https://njt.jog.gov.hu/jogszabaly/2026-76-00-00' },
  ],
  fields: [
    { key: 'revenue', kind: 'amount' },
    { key: 'months', kind: 'months' },
  ],
  defaults: { revenue: 12000000, months: 12 },
  compute(v) {
    const revenue = amount(v.revenue);
    const months = Math.min(12, Math.max(1, Math.round(amount(v.months)) || 12));
    const flat = 50000 * months;
    const cap = 1500000 * months;
    const over = Math.max(0, revenue - cap);
    const special = Math.round(over * 0.4);
    return {
      lines: [
        { key: 'flat', amount: flat },
        { key: 'cap', amount: cap },
        { key: 'special', amount: special, rate: 0.4 },
        { key: 'total', amount: flat + special, strong: true },
      ],
      warnings: over > 0 ? ['overCap'] : [],
    };
  },
};

/**
 * Romania, impozitul pe veniturile microîntreprinderilor (Codul fiscal
 * Titlul III, as amended by OUG 89/2025): one rate of 1 % of revenue from
 * 2026, for companies with revenue up to €100,000.
 */
const RO_MICRO: SimplifiedRegime = {
  id: 'ro-micro',
  country: 'RO',
  currency: 'RON',
  year: '2026',
  checked: '2026-12-06',
  sources: [
    { title: 'OUG nr. 89/2025 (ANAF)', url: 'https://static.anaf.ro/static/10/Anaf/legislatie/OUG_89_2025.pdf' },
    { title: 'ANAF – Ghidul microîntreprinderilor', url: 'https://static.anaf.ro/static/10/Galati/micro.pdf' },
  ],
  fields: [{ key: 'revenue', kind: 'amount' }],
  defaults: { revenue: 200000 },
  compute(v) {
    const revenue = amount(v.revenue);
    return { lines: [{ key: 'tax', amount: Math.round(revenue * 0.01), rate: 0.01, strong: true }], warnings: [] };
  },
};

/**
 * Austria, Basispauschalierung (EStG § 17 (1), 2026 values): flat expenses
 * of 15 % of turnover, at most €63,000, or 6 %, at most €25,200, for
 * consulting, writing, lecturing, teaching and § 22 Z 2 activities. Goods
 * and materials, wages and social insurance are deducted on top. Allowed
 * when the previous year's turnover was at most €420,000.
 */
export const AT_FLAT_EXPENSES = {
  general: { rate: 0.15, max: 63000 },
  reduced: { rate: 0.06, max: 25200 },
} as const;

const AT_BASISPAUSCHALIERUNG: SimplifiedRegime = {
  id: 'at-basispauschalierung',
  country: 'AT',
  currency: 'EUR',
  year: '2026',
  checked: '2026-12-06',
  sources: [{ title: 'Einkommensteuergesetz 1988, § 17 (RIS)', url: 'https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004570&Paragraf=17' }],
  fields: [
    { key: 'revenue', kind: 'amount' },
    { key: 'activity', kind: 'select', options: Object.keys(AT_FLAT_EXPENSES) },
    { key: 'goods', kind: 'amount' },
    { key: 'social', kind: 'amount' },
  ],
  defaults: { revenue: 80000, activity: 'general', goods: 0, social: 0 },
  compute(v) {
    const revenue = amount(v.revenue);
    const a = pick(AT_FLAT_EXPENSES, v.activity, 'general');
    const flat = Math.min(revenue * a.rate, a.max);
    const profit = revenue - flat - amount(v.goods) - amount(v.social);
    return {
      lines: [
        { key: 'flat', amount: round2(flat), rate: a.rate },
        { key: 'profit', amount: round2(profit), strong: true },
      ],
      warnings: revenue > 420000 ? ['overLimit'] : [],
    };
  },
};

/**
 * United Kingdom, trading allowance (ITTOIA 2005 Part 6A): the first £1,000
 * of gross trading income is tax-free and need not be reported; above it
 * the trader deducts either £1,000 or the actual expenses, not both.
 */
const GB_TRADING_ALLOWANCE: SimplifiedRegime = {
  id: 'gb-trading-allowance',
  country: 'GB',
  currency: 'GBP',
  year: '2026/27',
  checked: '2026-12-06',
  sources: [{ title: 'GOV.UK – Tax-free allowances on property and trading income', url: 'https://www.gov.uk/guidance/tax-free-allowances-on-property-and-trading-income' }],
  fields: [
    { key: 'revenue', kind: 'amount' },
    { key: 'expenses', kind: 'amount' },
  ],
  defaults: { revenue: 3000, expenses: 400 },
  compute(v) {
    const revenue = amount(v.revenue);
    const withAllowance = Math.max(0, revenue - 1000);
    const withExpenses = Math.max(0, revenue - amount(v.expenses));
    const best = Math.min(withAllowance, withExpenses);
    return {
      lines: [
        { key: 'withAllowance', amount: round2(withAllowance) },
        { key: 'withExpenses', amount: round2(withExpenses) },
        { key: 'best', amount: round2(best), strong: true },
      ],
      warnings: revenue <= 1000 ? ['noReport'] : withAllowance < withExpenses ? ['useAllowance'] : ['useExpenses'],
    };
  },
};

export const SIMPLIFIED_REGIMES: readonly SimplifiedRegime[] = [
  IT_FORFETTARIO,
  FR_MICRO,
  PT_SIMPLIFICADO,
  PL_RYCZALT,
  HU_KATA,
  RO_MICRO,
  AT_BASISPAUSCHALIERUNG,
  GB_TRADING_ALLOWANCE,
];

export function simplifiedRegime(id: string | null | undefined): SimplifiedRegime | undefined {
  return SIMPLIFIED_REGIMES.find((r) => r.id === id);
}
