// Lists Czech and Slovak terms a visitor from another country still reads on
// the public site. Run against a built app (`next start`, EXTRA_COUNTRIES=all
// or the production list):
//
//   node scripts/sweep-home-market-text.mjs [baseUrl] [--countries=US,DE,IE,JP] [--locale=en] [--json=out.json] [--only=/guides,/calculators]
//
// Takes every URL of the sitemap in the locale, requests it once per country
// with the `billanta_country` cookie (the visitor's own pick, so the middleware
// renders that country's variant) and searches the visible text: scripts,
// styles, JSON-LD and the head are dropped, and so is everything inside an
// element marked `data-other-countries` (the folded "Rules in other countries"
// section, kept in the DOM for links) or `data-country-picker` (the list of
// countries, where "Czechia" belongs), and the options of a `<select>` (a
// country or currency picker, read only once opened).
//
// Pages that are themselves about Czech or Slovak rules (a Czech VAT guide,
// the Fakturoid comparison, a glossary term) are skipped by HOME_MARKET_PAGES:
// what matters there is that the hubs and menus do not push them at a foreign
// visitor, which this sweep checks on every other page. Exits 1 when a hit is
// left outside those pages and outside ALLOWED.
//
// The title and description are checked too (`meta` in the output): they are
// the same for every country, so on a page not about Czech or Slovak rules an
// English one should not name them either.
const args = process.argv.slice(2);
const flag = (name, fallback) => args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const base = (args.find((a) => !a.startsWith('--')) ?? 'http://localhost:3100').replace(/\/$/, '');
const countries = flag('countries', 'US,DE,IE,JP').split(',');
const locale = flag('locale', 'en');
const jsonOut = flag('json', null);
const only = flag('only', null);
const concurrency = Number(flag('concurrency', '6'));

/** Whole words, case-sensitive where a lower-case form would be an ordinary word. */
const TERMS = [
  ['Czech', /\bCzech\b/g],
  ['Czechia', /\bCzechia\b/g],
  ['Czech Republic', /\bCzech Republic\b/g],
  ['Slovak', /\bSlovak\b/g],
  ['Slovakia', /\bSlovakia\b/g],
  ['Prague', /\bPrague\b/g],
  ['Brno', /\bBrno\b/g],
  ['Bratislava', /\bBratislava\b/g],
  ['IČO', /\bI[ČC]O\b/g],
  ['DIČ', /\bDI[ČC]\b/g],
  ['IČ DPH', /\bI[ČC] DPH\b/g],
  ['ARES', /\bARES\b/g],
  ['RPO', /\bRPO\b/g],
  ['ISDOC', /\bISDOC\b/g],
  ['CZK', /\bCZK\b/g],
  ['Kč', /\bKč\b/g],
  ['Fio', /\bFio\b/g],
  ['ČNB/CNB', /\b[ČC]NB\b/g],
  ['datová schránka', /datov(?:á|é|ou) schránk/gi],
  ['EET', /\bEET\b/g],
  ['OSVČ', /\bOSV[ČC]\b/g],
  ['SZČO', /\bSZ[ČC]O\b/g],
  ['živnost', /živnost/gi],
  ['Pohoda', /\bPohod[ay]\b/g],
  ['Money S3', /\bMoney S[35]\b/g],
  ['KROS', /\bKROS\b/g],
  ['Fakturoid', /\bFakturoid\b/g],
  ['iDoklad', /\biDoklad\b/g],
  ['SuperFaktura', /\bSuperFaktura\b/g],
  ['Vyfakturuj', /\bVyfakturuj\b/g],
  ['Billdu', /\bBilldu\b/g],
  ['Herohero', /\bHerohero\b/g],
  ['Forendors', /\bForendors\b/g],
  ['QR Platba', /\bQR Platba\b/g],
  ['PAY by square', /\bPAY by square\b/gi],
  ['crowns', /\bcrowns?\b/gi],
  ['koruna', /\bkorun[ay]?\b/gi]
];

/**
 * The same in Czech and Slovak text (`--locale=cs`). `\b` does not see
 * letters with diacritics as word characters, hence the lookarounds. DPH is
 * the plain word for VAT, but next to another country's tax it reads as the
 * Czech one: the packs name their tax themselves.
 */
const L = '(?<![\\p{L}])';
const R = '(?![\\p{L}])';
const word = (src, flags = 'gu') => new RegExp(L + src + R, flags);
const TERMS_CS = [
  ['Česko/český', word('[Čč]esk\\p{L}*')],
  ['Slovensko/slovenský', word('[Ss]lovensk\\p{L}*')],
  ['ČR', word('ČR')],
  ['IČO', word('IČO')],
  ['DIČ', word('DIČ')],
  ['IČ DPH', word('IČ DPH')],
  ['DPH', word('DPH')],
  ['ARES', word('ARES')],
  ['RPO', word('RPO')],
  ['ISDOC', word('ISDOC')],
  ['CZK', word('CZK')],
  ['Kč', word('Kč')],
  ['ČNB', word('ČNB')],
  ['OSVČ', word('OSVČ')],
  ['SZČO', word('SZČO')],
  ['živnost', word('[Žž]ivnost\\p{L}*')],
  ['datová schránka', word('datov\\p{L}+ schránk\\p{L}*', 'giu')],
  ['Pohoda', word('Pohod[ay]')],
  ['Money S3', word('Money S[35]')],
  ['Fakturoid', word('Fakturoid')],
  ['iDoklad', word('iDoklad')],
  ['SuperFaktura', word('SuperFaktur\\p{L}*')],
  ['koruna', word('korun\\p{L}*', 'giu')]
];
const ACTIVE_TERMS = locale === 'en' ? TERMS : TERMS_CS;

/**
 * Locale-less paths whose subject is Czech or Slovak rules or apps. They may
 * mention both all they like; the sweep skips them.
 */
const HOME_MARKET_PAGES = [
  /^\/guides\/(vat-return-control-statement|identified-person|e-invoicing-slovakia-2027|eet-2027)$/,
  // calculators scoped CZ / SK in lib/resource-scope.ts
  /^\/calculators\/(self-employed-tax|slovak-self-employed-tax|flat-tax|vat|minimum-advances|cnb-exchange-rates|qr-payment|iban|tax-calendar|unreliable-vat-payer|invoice-requirements|isdoc-viewer)$/,
  /^\/calculators\/(vat|tax-calendar|invoice-requirements)\/(cz|sk)$/,
  /^\/calculators\/exchange-rates\/(cnb|nbs)$/,
  /^\/calculators\/simplified-tax\/(cz|sk)[^/]*$/,
  /^\/crypto-tax\/(cz|sk)$/,
  /^\/guides\/crypto-tax\/(cz|sk)$/,
  /^\/glossary\/[^/]+$/,
  /^\/blog\/[^/]+$/,
  /^\/invoicing\/.+$/,
  /^\/directory\/town\/.+$/,
  // the Czech and Slovak apps' comparisons and switch guides
  /^\/compare\/(fakturoid|idoklad|superfaktura|vyfakturuj|kros|billdu|bitfaktura|pohoda|money)$/,
  /^\/switch\/.+$/,
  /^\/invoicing-in\/(cz|sk)$/
];

/**
 * Hits outside those pages that stay on purpose, by path and term. Billing
 * rules on /pricing wait for the owner's decision (trial per IČO, CZK-only
 * bank transfer, Business add-on, ISDOC in Free).
 */
const ALLOWED = [{ path: /^\/pricing$/, terms: ['IČO', 'CZK', 'ISDOC', 'Kč', 'crowns'] }];

const isHomeMarketPage = (path) => HOME_MARKET_PAGES.some((re) => re.test(path));

async function sitemapPaths() {
  const index = await (await fetch(`${base}/sitemap.xml`)).text();
  const shards = [...index.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  const paths = new Set();
  for (const shard of shards) {
    const xml = await (await fetch(base + shard)).text();
    for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
      const p = new URL(m[1]).pathname;
      if (p === `/${locale}` || p.startsWith(`/${locale}/`)) paths.add(p.slice(locale.length + 1) || '/');
    }
  }
  // Hubs a sitemap built without the backend leaves out (no blog posts).
  for (const p of ['/blog']) paths.add(p);
  return [...paths].sort();
}

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const SKIP_ATTR = /\sdata-(?:other-countries|country-picker)(?:[\s=>/]|$)/;

/** The text a reader sees in the body, minus the skipped subtrees. */
export function visibleText(html) {
  const start = html.indexOf('<body');
  let body = start >= 0 ? html.slice(start) : html;
  body = body.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<template[\s\S]*?<\/template>/gi, ' ');
  body = body.replace(/<!--[\s\S]*?-->/g, '');
  const out = [];
  const stack = [];
  let skipDepth = -1;
  const re = /<(\/?)([a-zA-Z][\w-]*)([^>]*)>|([^<]+)/g;
  for (let m = re.exec(body); m; m = re.exec(body)) {
    if (m[4] !== undefined) {
      if (skipDepth < 0) out.push(m[4]);
      continue;
    }
    const [, close, rawName, attrs] = m;
    const name = rawName.toLowerCase();
    if (close) {
      const at = stack.lastIndexOf(name);
      if (at >= 0) stack.length = at;
      if (skipDepth >= 0 && stack.length <= skipDepth) skipDepth = -1;
      continue;
    }
    if (VOID.has(name) || attrs.trimEnd().endsWith('/')) continue;
    stack.push(name);
    if (skipDepth < 0 && (name === 'select' || SKIP_ATTR.test(attrs))) skipDepth = stack.length - 1;
    out.push(' ');
  }
  return out
    .join('')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ');
}

function hitsIn(text) {
  const hits = [];
  for (const [term, re] of ACTIVE_TERMS) {
    for (const m of text.matchAll(re)) {
      const from = Math.max(0, m.index - 60);
      hits.push({ term, context: text.slice(from, m.index + m[0].length + 60).trim() });
    }
  }
  return hits;
}

async function sweepPage(path, country) {
  const url = `${base}/${locale}${path === '/' ? '' : path}`;
  const res = await fetch(url, { headers: { cookie: `billanta_country=${country}` }, redirect: 'manual' });
  if (res.status !== 200) return { path, country, status: res.status, hits: [] };
  const html = await res.text();
  const head = html.slice(0, html.indexOf('<body'));
  const meta = [head.match(/<title>([\s\S]*?)<\/title>/)?.[1], head.match(/<meta name="description" content="([^"]*)"/)?.[1]].filter(Boolean).join(' | ');
  return { path, country, status: 200, hits: hitsIn(visibleText(html)), metaHits: hitsIn(meta) };
}

async function pool(items, worker) {
  const results = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await worker(items[i]);
      }
    })
  );
  return results;
}

const allPaths = (await sitemapPaths()).filter((p) => !only || only.split(',').some((o) => (o === '/' ? p === '/' : p.startsWith(o))));
const swept = allPaths.filter((p) => !isHomeMarketPage(p));
console.log(`${allPaths.length} ${locale} paths in the sitemap, ${allPaths.length - swept.length} about CZ/SK skipped, ${swept.length} swept for ${countries.join(', ')}`);

const jobs = swept.flatMap((path) => countries.map((country) => ({ path, country })));
const results = await pool(jobs, ({ path, country }) => sweepPage(path, country));

const summary = {};
let open = 0;
for (const country of countries) {
  const rows = results.filter((r) => r.country === country);
  const bad = rows.filter((r) => r.status !== 200);
  const withHits = rows.filter((r) => r.hits.length);
  const allowedOf = (r) => r.hits.filter((h) => ALLOWED.some((a) => a.path.test(r.path) && a.terms.includes(h.term)));
  const total = withHits.reduce((n, r) => n + r.hits.length, 0);
  const allowed = withHits.reduce((n, r) => n + allowedOf(r).length, 0);
  open += total - allowed;
  summary[country] = { pages: rows.length, pagesWithHits: withHits.length, hits: total, allowed, nonOk: bad.map((r) => `${r.path} ${r.status}`) };
  console.log(`\n== ${country}: ${total} hits on ${withHits.length}/${rows.length} pages (${allowed} allowed)${bad.length ? `, ${bad.length} non-200` : ''}`);
  for (const r of withHits.sort((a, b) => b.hits.length - a.hits.length)) {
    const terms = {};
    for (const h of r.hits) terms[h.term] = (terms[h.term] ?? 0) + 1;
    console.log(`  ${r.path}  ${Object.entries(terms).map(([t, n]) => `${t}×${n}`).join(' ')}`);
  }
}

const metaRows = results.filter((r) => r.country === countries[0] && r.metaHits?.length);
console.log(`\n== title/description: ${metaRows.length} pages name Czech or Slovak terms`);
for (const r of metaRows) console.log(`  ${r.path}  ${r.metaHits.map((h) => h.term).join(' ')}`);

if (jsonOut) {
  const { writeFileSync } = await import('node:fs');
  writeFileSync(jsonOut, JSON.stringify({ base, locale, countries, summary, results: results.filter((r) => r.hits.length || r.metaHits?.length || r.status !== 200) }, null, 2));
}
summary.metaPages = metaRows.length;
console.log(`\n${JSON.stringify(summary)}`);
process.exit(open > 0 ? 1 : 0);
