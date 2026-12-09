// Checks the per-country marketing variants against a running server
// (`next start`): the visitor's country is in the server HTML, the response
// is not shared between visitors, and the title, description, canonical,
// hreflang and JSON-LD are byte-identical whichever variant a request lands on.
//
//   node scripts/check-country-variants.mjs [baseUrl]
const base = process.argv[2] ?? 'http://localhost:3100';

const requests = [
  { path: '/en', geo: 'US', want: 'US' },
  { path: '/en', geo: 'DE', want: 'DE' },
  // Czech is not a language a US visitor reads: the Czech page stays Czech.
  { path: '/cs', geo: 'US', want: 'CZ' },
  { path: '/cs', geo: null, want: 'CZ' },
  { path: '/en', geo: 'US', cookie: 'DE', want: 'DE' },
  // The copy follows the country too: LEI only in the US, VIES + LEI in Germany.
  { path: '/en/features/company-lookup-ares', geo: 'US', want: 'US', has: 'come from the LEI index', lacks: 'VIES' },
  { path: '/en/features/company-lookup-ares', geo: 'DE', want: 'DE', has: 'Any EU company by VAT number via VIES', lacks: 'ARES' },
  { path: '/en/features/bilingual-invoices', geo: 'US', want: 'US', has: 'Issue date / Fecha de expedición', lacks: 'Datum vystavení' },
  { path: '/en/features/bilingual-invoices', geo: 'DE', want: 'DE', has: 'Rechnungsdatum / Issue date', lacks: 'Datum vystavení' },
  { path: '/cs/features/bilingual-invoices', geo: 'US', want: 'CZ', has: 'Odběratel / Customer' },
  { path: '/en/pricing', geo: 'US', want: 'US' },
  { path: '/en/pricing', geo: 'DE', want: 'DE' },
  // The hubs lead with the visitor's own country; Czech and Slovak rules only for CZ and SK.
  { path: '/en/guides', geo: 'US', want: 'US', has: 'Guides for a business in the United States', lacks: 'Most guides cover Czech VAT' },
  { path: '/en/guides', geo: 'DE', want: 'DE', has: 'Guides for a business in Germany', lacks: 'Most guides cover Czech VAT' },
  { path: '/en/guides', geo: 'US', cookie: 'CZ', want: 'CZ', has: 'Most guides cover Czech VAT', lacks: 'Rules in other countries' },
  { path: '/en/calculators', geo: 'US', want: 'US', has: 'Rules in other countries' },
  { path: '/en/calculators', geo: 'US', cookie: 'CZ', want: 'CZ', lacks: 'Rules in other countries' },
  { path: '/en', geo: 'JP', want: 'JP', has: 'Which countries can I use Billanta in?', lacks: 'outside Czechia and Slovakia' },
  { path: '/en', geo: 'US', cookie: 'CZ', want: 'CZ', has: 'outside Czechia and Slovakia' }
];

async function fetchPage({ path, geo, cookie }) {
  const headers = {};
  if (geo) headers['cf-ipcountry'] = geo;
  if (cookie) headers.cookie = `billanta_country=${cookie}`;
  const res = await fetch(base + path, { headers, redirect: 'manual' });
  return { status: res.status, cacheControl: res.headers.get('cache-control') ?? '', html: await res.text() };
}

/** The tags a crawler reads as facts about the page, in document order. */
function seoTags(html) {
  const tags = [
    ...html.matchAll(/<title>[\s\S]*?<\/title>/g),
    ...html.matchAll(/<meta[^>]*(?:name|property)="(?:description|og:title|og:description|twitter:title|twitter:description)"[^>]*>/g),
    ...html.matchAll(/<link[^>]*rel="(?:canonical|alternate)"[^>]*>/g),
    ...html.matchAll(/<script type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/g)
  ].map((m) => m[0]);
  return tags.join('\n');
}

/** The country the server rendered for, as handed to the client provider. */
function renderedCountry(html) {
  return html.match(/initialCountry\\?":\\?"([A-Z]{2})/)?.[1] ?? null;
}

let failed = 0;
const fail = (msg) => {
  failed++;
  console.error(`FAIL ${msg}`);
};
const seoByPath = new Map();

for (const r of requests) {
  const label = `${r.path} geo=${r.geo ?? '-'}${r.cookie ? ` cookie=${r.cookie}` : ''}`;
  const page = await fetchPage(r);
  if (page.status !== 200) {
    fail(`${label}: status ${page.status}`);
    continue;
  }
  const country = renderedCountry(page.html);
  if (country !== r.want) fail(`${label}: rendered ${country}, want ${r.want}`);
  // Text checks look at the visible body only: not the head (metadata is the default country's on purpose)
  // and not the RSC payload, which carries every country's copy.
  const body = page.html.slice(page.html.indexOf('<body')).replace(/<script[\s\S]*?<\/script>/g, '');
  if (r.has && !body.includes(r.has)) fail(`${label}: missing "${r.has}"`);
  if (r.lacks && body.includes(r.lacks)) fail(`${label}: still says "${r.lacks}"`);
  if (!/\bprivate\b/.test(page.cacheControl)) fail(`${label}: Cache-Control "${page.cacheControl}" is shareable`);
  const seo = seoTags(page.html);
  if (!seo.includes('rel="canonical"')) fail(`${label}: no canonical`);
  const first = seoByPath.get(r.path);
  if (first === undefined) seoByPath.set(r.path, seo);
  else if (first !== seo) fail(`${label}: canonical/hreflang/JSON-LD differ from the first ${r.path} variant`);
  console.log(`ok? ${label} -> ${country}, ${page.cacheControl}, ${seo.length} bytes of SEO tags`);
}

if (failed) {
  console.error(`${failed} check(s) failed`);
  process.exit(1);
}
console.log('all variant checks passed');
