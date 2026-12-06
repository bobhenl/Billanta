import type { CountryPack } from './types.js';

/**
 * Sanity checks every country pack must pass. Each pack's test calls this, so
 * a pack cannot ship with an unsorted rate history, an example ID that fails
 * its own validator or holidays outside the year.
 */
export function countryPackProblems(pack: CountryPack): string[] {
  const problems: string[] = [];
  const isoDate = /^\d{4}-\d{2}-\d{2}$/;

  if (!/^[A-Z]{2}$/.test(pack.code)) problems.push(`code ${pack.code} is not ISO 3166-1 alpha-2`);
  if (!/^[A-Z]{3}$/.test(pack.currency)) problems.push(`currency ${pack.currency} is not ISO 4217`);
  if (!isoDate.test(pack.verifiedAt)) problems.push('verifiedAt is not an ISO date');
  if (pack.locales.length === 0) problems.push('no locales');
  if (pack.sources.length === 0) problems.push('no sources');

  for (const id of pack.taxIds) {
    if (!id.validate(id.normalize(id.example))) problems.push(`example ${id.example} fails ${id.label.en}`);
    if (id.validate('')) problems.push(`${id.label.en} accepts an empty string`);
  }

  const sets = pack.indirectTax.rateSets;
  if (pack.indirectTax.kind !== 'none' && sets.length === 0) problems.push('tax without rate sets');
  for (let i = 1; i < sets.length; i++) {
    const prev = sets[i - 1]!;
    const cur = sets[i]!;
    if (prev.subdivision === cur.subdivision && prev.validFrom > cur.validFrom) {
      problems.push(`rate sets not sorted at ${cur.validFrom}`);
    }
  }
  for (const set of sets) {
    if (!isoDate.test(set.validFrom)) problems.push(`rate set date ${set.validFrom}`);
    for (const r of set.rates) if (r.rate < 0 || r.rate >= 100) problems.push(`rate ${r.rate} out of range`);
  }

  for (const m of pack.einvoicing) {
    if (m.from !== 'in_force' && !isoDate.test(m.from)) problems.push(`mandate date ${m.from}`);
  }

  const year = 2026;
  for (const d of pack.holidays(year)) {
    if (!isoDate.test(d) || !d.startsWith(`${year}-`)) problems.push(`holiday ${d} not in ${year}`);
  }
  for (const d of pack.deadlines?.(year) ?? []) {
    if (!isoDate.test(d.date)) problems.push(`deadline ${d.kind} date ${d.date}`);
  }

  const https = (url: string) => url.startsWith('https://');
  const cal = pack.taxCalendar;
  if (cal) {
    // Saved "mute this kind" choices refer to these keys, so they must be unique and namespaced.
    // The dashboard config accepts keys of up to 32 characters.
    const prefix = `${pack.code.toLowerCase()}.`;
    const keys = new Set<string>();
    for (const k of cal.kinds) {
      if (!k.key.startsWith(prefix) || !/^[a-z]{2}\.[a-z0-9_]{1,29}$/.test(k.key)) problems.push(`calendar key ${k.key}`);
      if (keys.has(k.key)) problems.push(`calendar key ${k.key} twice`);
      keys.add(k.key);
      if (!https(k.source.url)) problems.push(`calendar ${k.key} source is not https`);
      if (!isoDate.test(k.checked)) problems.push(`calendar ${k.key} checked date`);
    }
    for (const y of [year, year + 1]) {
      const list = cal.deadlines(y);
      if (list.length === 0) problems.push(`no calendar deadlines in ${y}`);
      list.forEach((d, i) => {
        if (!keys.has(d.key)) problems.push(`deadline key ${d.key} has no kind`);
        if (!isoDate.test(d.date) || !d.date.startsWith(`${y}-`)) problems.push(`deadline ${d.key} date ${d.date} not in ${y}`);
        if (d.period && !(isoDate.test(d.period.from) && d.period.from <= d.period.to && d.period.from < d.date)) {
          problems.push(`deadline ${d.key} period ${d.period.from}..${d.period.to}`);
        }
        if (i > 0 && list[i - 1]!.date > d.date) problems.push(`deadlines not sorted at ${d.date}`);
      });
    }
  }

  const rs = pack.returnSummary;
  if (rs) {
    if (!https(rs.portal.url) || !https(rs.source.url)) problems.push(`return ${rs.form} link is not https`);
    if (!isoDate.test(rs.checked)) problems.push(`return ${rs.form} checked date`);
    const zero = { standardNet: 0, tax: 0, zeroNet: 0, exemptNet: 0, euNet: 0 };
    const boxes = rs.boxes({ sales: zero, purchases: { net: 0, tax: 0 }, byRate: [] });
    if (new Set(boxes.map((b) => b.code)).size !== boxes.length) problems.push(`return ${rs.form} box codes repeat`);
  }

  const df = pack.defaults;
  if (df) {
    const [mm, dd] = df.fiscalYearStart.split('-').map(Number);
    if (!/^\d{2}-\d{2}$/.test(df.fiscalYearStart) || !(mm! >= 1 && mm! <= 12 && dd! >= 1 && dd! <= 31)) {
      problems.push(`fiscal year start ${df.fiscalYearStart}`);
    }
    if (!Number.isInteger(df.paymentTermsDays) || df.paymentTermsDays <= 0) problems.push(`payment terms ${df.paymentTermsDays}`);
    if (df.source && !https(df.source.url)) problems.push('defaults source is not https');
  }

  return problems;
}
