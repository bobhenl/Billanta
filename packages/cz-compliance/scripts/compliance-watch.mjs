#!/usr/bin/env node
// Compares the country packs with official data. Run after `pnpm --filter
// @faktur/cz-compliance build`; see src/compliance-watch.ts for what is checked.
//
//   node scripts/compliance-watch.mjs                 full check, report to --out
//   node scripts/compliance-watch.mjs --reviews-only  only pack review dates, as CI warnings
//
// Exits non-zero only when the check itself could not run. Findings are
// reported through the output file and `findings=true` in $GITHUB_OUTPUT.
import { appendFileSync, writeFileSync } from 'node:fs';
import {
  COUNTRY_PACKS,
  RATE_SOURCES,
  REVIEW_MAX_AGE_DAYS,
  TEDB_SOAP_ACTION,
  TEDB_URL,
  VAT_RATES,
  compareVatRates,
  feedFinding,
  fetchRateList,
  hasFindings,
  packVatRates,
  parseCnbDay,
  parseTedbRates,
  staleReviews,
  tedbRequestBody,
  watchReport,
  CNB_DAILY_URL,
} from '../dist/index.js';

const args = process.argv.slice(2);
const out = args.includes('--out') ? args[args.indexOf('--out') + 1] : null;
const day = new Date().toISOString().slice(0, 10);
const packs = Object.values(COUNTRY_PACKS);
const stale = staleReviews(packs, day);

if (args.includes('--reviews-only')) {
  for (const s of stale) {
    console.log(`::warning title=Country pack review is due::${s.code} was last checked ${s.verifiedAt} (${s.ageDays} days ago, limit ${REVIEW_MAX_AGE_DAYS}).`);
  }
  console.log(`${packs.length} packs, ${stale.length} due for review.`);
  process.exit(0);
}

// VAT: every EU pack plus CZ and SK, which still live outside the packs.
const expected = packs
  .filter((p) => p.region === 'eu')
  .map((p) => packVatRates(p, day))
  .filter(Boolean);
for (const [code, set] of Object.entries(VAT_RATES)) {
  const rates = set.rates.filter((r) => r > 0);
  expected.push({ code, standard: Math.max(...rates), rates: [...rates].sort((a, b) => b - a) });
}
const tedb = await fetch(TEDB_URL, {
  method: 'POST',
  headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: `"${TEDB_SOAP_ACTION}"` },
  body: tedbRequestBody(expected.map((e) => e.code), day),
  signal: AbortSignal.timeout(120_000),
});
if (!tedb.ok) throw new Error(`TEDB answered ${tedb.status}`);
const official = parseTedbRates(await tedb.text());
if (official.size === 0) throw new Error('TEDB answer had no rates; the format may have changed');
const vat = compareVatRates(expected, official);

// Exchange rates: every central-bank feed the app converts with, and ČNB.
const feeds = [];
for (const spec of RATE_SOURCES) {
  const f = feedFinding(spec, await fetchRateList(spec, null, undefined, 30_000), day);
  if (f) feeds.push(f);
}
const cnb = await fetch(CNB_DAILY_URL, { signal: AbortSignal.timeout(30_000) })
  .then((r) => (r.ok ? r.text() : null))
  .catch(() => null);
const cnbDay = cnb ? parseCnbDay(cnb) : null;
const cnbFinding = feedFinding(
  { short: 'ČNB', frequency: 'daily' },
  cnbDay ? { date: cnbDay.date, rows: [...cnbDay.rates].map(([code, r]) => ({ code, perUnit: r.rate, quoted: r.rate, units: 1 })) } : null,
  day
);
if (cnbFinding) feeds.push(cnbFinding);

const result = { day, stale, vat, feeds };
const report = watchReport(result);
console.log(report);
if (out) writeFileSync(out, report + '\n');
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report + '\n');
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `findings=${hasFindings(result)}\n`);
