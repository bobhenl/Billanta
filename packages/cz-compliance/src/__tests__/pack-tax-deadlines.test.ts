import { describe, expect, it } from 'vitest';
import { countryPackProblems } from '../countries/contract.js';
import { countryPack } from '../countries/index.js';
import type { CountryPack } from '../countries/types.js';
import { localized } from '../country-profile.js';
import { defaultPackTaxKeys, hasPackTaxCalendar, isPackLegalEntityName, packDeadlineApplies, packTaxKinds, upcomingPackDeadlines } from '../pack-tax-deadlines.js';

const PACKS = ['DE', 'AT', 'NL', 'SE', 'DK', 'FI', 'EE', 'LV', 'LT', 'LU', 'MT', 'CY', 'CH', 'LI'] as const;
const pack = (code: string) => countryPack(code)!;
const dates = (code: string, kind: string, year = 2026) =>
  pack(code)
    .deadlines!(year)
    .filter((d) => d.kind === kind)
    .map((d) => d.date);
const day = (iso: string) => new Date(`${iso}T09:00:00`);

describe('reviewed pack calendars', () => {
  it.each(PACKS)('%s has reviewed deadlines with a source and a checked date', (code) => {
    const reviewed = pack(code).deadlines!(2026).filter((d) => d.source);
    expect(reviewed.length).toBeGreaterThan(0);
    for (const d of reviewed) {
      expect(d.source!.url).toMatch(/^https:\/\//);
      expect(d.checked).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(countryPackProblems(pack(code))).toEqual([]);
  });

  it('the contract rejects a sourced deadline without a checked date, and the reverse', () => {
    const broken = (extra: object): CountryPack => ({
      ...pack('DE'),
      deadlines: () => [{ date: '2026-01-10', kind: 'x', title: { en: 'x' }, ...extra }],
    });
    expect(countryPackProblems(broken({ source: { title: 't', url: 'https://example.test' } }))).toEqual([
      'deadline x has a source but no checked date',
    ]);
    expect(countryPackProblems(broken({ checked: '2026-12-06' }))).toEqual(['deadline x is checked but has no source']);
  });

  it('DE: UStVA on the 10th, moved off the weekend (§ 18 UStG, § 108 AO)', () => {
    // 2026-01-10 is a Saturday.
    expect(dates('DE', 'vat_return_monthly')[0]).toBe('2026-01-12');
    expect(dates('DE', 'vat_special_prepayment')).toEqual(['2026-02-10']);
    expect(dates('DE', 'income_tax_prepayment')).toEqual(['2026-03-10', '2026-06-10', '2026-09-10', '2026-12-10']);
  });

  it('AT: UVA on the 15th of the second month, moved off the weekend', () => {
    // 2026-02-15 is a Sunday.
    expect(dates('AT', 'vat_return_monthly')[1]).toBe('2026-02-16');
    expect(dates('AT', 'annual_returns')).toEqual(['2026-06-30']);
  });

  it('SE: the 17th in January and August for small monthly filers', () => {
    // 2026-01-17 is a Saturday.
    expect(dates('SE', 'vat_return_monthly')).toContain('2026-01-19');
    expect(dates('SE', 'vat_return_monthly')).toContain('2026-08-17');
  });

  it('DK: no monthly return in July; June is due 17 August', () => {
    const monthly = dates('DK', 'vat_return_monthly');
    expect(monthly.some((d) => d.startsWith('2026-07'))).toBe(false);
    expect(monthly).toContain('2026-08-17');
    expect(dates('DK', 'vat_return_half_yearly')).toEqual(['2026-03-02', '2026-09-01']);
  });

  it('FI: annual filers by the end of February, moved to the next banking day', () => {
    // 2026-02-28 is a Saturday.
    expect(dates('FI', 'vat_return_annual')).toEqual(['2026-03-02']);
    expect(dates('FI', 'vat_return_annual', 2028)).toEqual(['2028-02-29']);
  });

  it('EE: KMD on the 20th, past Midsummer', () => {
    // 2026-06-20 is a Saturday; Monday 22 June is a working day.
    expect(dates('EE', 'vat_return_monthly')).toContain('2026-06-22');
  });

  it('LV: return on the 20th, payment on the 23rd', () => {
    // 2026-05-23 is a Saturday.
    expect(dates('LV', 'vat_payment_monthly')).toContain('2026-05-25');
    expect(dates('LV', 'vat_return_quarterly')).toEqual(['2026-01-20', '2026-04-20', '2026-07-20', '2026-10-20']);
  });

  it('LU: "before the 15th" means the 14th; annual returns before 1 March and 1 May', () => {
    expect(dates('LU', 'vat_return_monthly')[0]).toBe('2026-01-14');
    expect(dates('LU', 'vat_return_quarterly')).toEqual(['2026-01-14', '2026-04-14', '2026-07-14', '2026-10-14']);
    expect(dates('LU', 'ec_sales_list')[0]).toBe('2026-01-24');
    expect(dates('LU', 'vat_return_annual_only')).toEqual(['2026-02-28']);
    expect(dates('LU', 'vat_return_annual_only', 2028)).toEqual(['2028-02-29']);
    expect(dates('LU', 'vat_return_annual')).toEqual(['2026-04-30']);
  });

  it('CH and LI cite their own MWSTG', () => {
    expect(pack('CH').deadlines!(2026)[0]!.source!.url).toContain('fedlex.admin.ch');
    expect(pack('LI').deadlines!(2026)[0]!.source!.url).toContain('gesetze.li');
    expect(pack('LI').deadlines!(2026)[0]!.frequency).toBe('quarterly');
  });
});

describe('upcomingPackDeadlines', () => {
  const gmbh = { country: 'DE', vatStatus: 'payer' as const, legalEntity: true };

  it('lists the next items with stable keys and days left', () => {
    const list = upcomingPackDeadlines(gmbh, day('2026-01-05'), 10);
    expect(list.map((d) => [d.key, d.date, d.daysLeft])).toContainEqual(['de.vat_return_monthly', '2026-01-12', 7]);
    expect(list.every((d) => d.date >= '2026-01-05' && d.daysLeft <= 10)).toBe(true);
    expect(list.map((d) => d.daysLeft)).toEqual([...list.map((d) => d.daysLeft)].sort((a, b) => a - b));
  });

  it('crosses into the next year', () => {
    const list = upcomingPackDeadlines(gmbh, day('2026-12-28'), 20);
    expect(list.some((d) => d.date.startsWith('2027-01'))).toBe(true);
  });

  it('shows sole-trader items only to sole traders and VAT items only to payers', () => {
    const soleNonPayer = upcomingPackDeadlines(
      { country: 'DE', vatStatus: 'non_payer', legalEntity: false },
      day('2026-03-01'),
      15,
    );
    expect(soleNonPayer.map((d) => d.key)).toEqual(['de.income_tax_prepayment']);
    expect(upcomingPackDeadlines(gmbh, day('2026-03-01'), 15).map((d) => d.key)).not.toContain('de.income_tax_prepayment');
  });

  it('hides deadlines without a source (LT FR0564)', () => {
    const list = upcomingPackDeadlines({ country: 'LT', vatStatus: 'payer', legalEntity: true }, day('2026-12-01'), 40);
    expect(list.map((d) => d.key)).toEqual(['lt.isaf', 'lt.vat_return_monthly']);
  });

  it('is empty for CZ and SK, which use tax-deadlines.ts', () => {
    expect(upcomingPackDeadlines({ ...gmbh, country: 'CZ' }, day('2026-01-05'))).toEqual([]);
    expect(upcomingPackDeadlines({ ...gmbh, country: 'SK' }, day('2026-01-05'))).toEqual([]);
  });
});

describe('picked kinds (one model for the EU and the keyed packs)', () => {
  const gb = { country: 'GB', vatStatus: 'payer' as const, legalEntity: true };

  it('lists opt-in kinds for the picker but leaves them out by default', () => {
    expect(packTaxKinds(gb).find((k) => k.key === 'gb.vat_monthly')).toMatchObject({ optIn: true });
    expect(defaultPackTaxKeys(gb)).not.toContain('gb.vat_monthly');
    expect(upcomingPackDeadlines(gb, '2026-12-20', 60).map((d) => d.key)).not.toContain('gb.vat_monthly');
    expect(upcomingPackDeadlines(gb, '2026-12-20', 60, ['gb.vat_monthly']).map((d) => d.date)).toEqual(['2027-01-07', '2027-02-07']);
  });

  it('EU packs have no opt-in kinds, so the defaults are every kind that applies', () => {
    const gmbh = { country: 'DE', vatStatus: 'payer' as const, legalEntity: true };
    expect(defaultPackTaxKeys(gmbh)).toEqual(packTaxKinds(gmbh).map((k) => k.key));
    expect(upcomingPackDeadlines(gmbh, day('2026-01-05'), 10)).toEqual(upcomingPackDeadlines(gmbh, day('2026-01-05'), 10, defaultPackTaxKeys(gmbh)));
  });

  it('keeps the localized appliesTo text of a keyed pack', () => {
    const ca = { country: 'CA', vatStatus: 'payer' as const, legalEntity: false };
    const kind = packTaxKinds(ca).find((k) => k.key === 'ca.gst_hst_quarterly');
    expect(kind?.appliesTo?.fr).toContain('TPS/TVH');
  });
});

describe('packDeadlineApplies', () => {
  const p = (vatStatus: 'payer' | 'identified' | 'non_payer', legalEntity = true) => ({ vatStatus, legalEntity });
  it('maps the audience to who has to act', () => {
    expect(packDeadlineApplies({}, p('payer'))).toBe(true);
    expect(packDeadlineApplies({}, p('identified'))).toBe(false);
    expect(packDeadlineApplies({ audience: 'ec_sales_list' }, p('identified'))).toBe(true);
    expect(packDeadlineApplies({ audience: 'ec_sales_list' }, p('non_payer'))).toBe(false);
    expect(packDeadlineApplies({ audience: 'everyone' }, p('non_payer'))).toBe(true);
    expect(packDeadlineApplies({ audience: 'sole_trader' }, p('payer', true))).toBe(false);
    expect(packDeadlineApplies({ audience: 'sole_trader' }, p('non_payer', false))).toBe(true);
  });
});

describe('hasPackTaxCalendar', () => {
  it('is true for reviewed packs only', () => {
    for (const code of PACKS) expect(hasPackTaxCalendar(code)).toBe(true);
    expect(hasPackTaxCalendar('CZ')).toBe(false);
    expect(hasPackTaxCalendar('SK')).toBe(false);
    expect(hasPackTaxCalendar('XX')).toBe(false);
    expect(hasPackTaxCalendar(null)).toBe(false);
  });
});

describe('localized', () => {
  it('falls back from the region to the language, then English', () => {
    const t = { de: 'USt-Voranmeldung', en: 'VAT return' };
    expect(localized(t, 'de')).toBe('USt-Voranmeldung');
    expect(localized(t, 'de-CH')).toBe('USt-Voranmeldung');
    expect(localized(t, 'cs')).toBe('VAT return');
  });
});

describe('isPackLegalEntityName', () => {
  it('recognises company forms of the pack countries', () => {
    for (const n of ['Muster GmbH', 'Muster UG (haftungsbeschränkt)', 'Voorbeeld B.V.', 'Exempel AB', 'Eksempel ApS', 'Esimerkki Oy', 'Näidis OÜ', 'Piemērs SIA', 'Pavyzdys UAB', 'Exemple S.à r.l.', 'Example Ltd', 'Beispiel AG'])
      expect(isPackLegalEntityName(n)).toBe(true);
  });
  it('leaves sole traders out, including the German e.K.', () => {
    for (const n of ['Max Mustermann', 'Mustermann e.K.', 'Lisa Svensson', 'Toy Workshop', null]) expect(isPackLegalEntityName(n)).toBe(false);
  });
});
