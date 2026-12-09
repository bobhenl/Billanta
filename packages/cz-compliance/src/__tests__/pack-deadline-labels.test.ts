import { describe, expect, it } from 'vitest';
import { COUNTRY_PACKS, countryPack } from '../countries/index.js';
import { hasSampleNames } from '../country-samples.js';
import { packDeadlineLabel } from '../pack-deadline-labels.js';
import { isActiveCountry } from '../tenant-country.js';

/** The countries that get an /invoicing-in page once opened (the frontend's landingCountries with EXTRA_COUNTRIES=all). */
const LANDING = Object.keys(COUNTRY_PACKS)
  .map((c) => c.toUpperCase())
  .filter((c) => !isActiveCountry(c) && hasSampleNames(c) && (countryPack(c)?.invoice.requirements.length ?? 0) > 0);

describe('pack deadline labels', () => {
  it('covers the countries with a public page', () => {
    expect(LANDING).toEqual(expect.arrayContaining(['AT', 'AU', 'CA', 'CH', 'DE', 'GB', 'JP', 'LI', 'US']));
  });

  it('has a structured title for every deadline kind of those countries', () => {
    const missing: string[] = [];
    for (const code of LANDING) {
      for (const year of [2025, 2026, 2027]) {
        for (const d of countryPack(code)!.deadlines?.(year) ?? []) {
          if (!packDeadlineLabel(code, d.kind)) missing.push(`${code}.${d.kind}`);
        }
      }
    }
    expect([...new Set(missing)]).toEqual([]);
  });

  it('keeps brackets out of the native terms, so the printed title never nests them', () => {
    for (const code of LANDING) {
      for (const d of countryPack(code)!.deadlines?.(2026) ?? []) {
        const label = packDeadlineLabel(code, d.kind)!;
        expect(`${label.native ?? ''}${label.variantNative ?? ''}`).not.toMatch(/[()]/);
      }
    }
  });

  it('agrees with the frequency the pack gives', () => {
    for (const code of LANDING) {
      for (const d of countryPack(code)!.deadlines?.(2026) ?? []) {
        const label = packDeadlineLabel(code, d.kind)!;
        if (d.frequency && label.frequency && d.frequency !== label.frequency) throw new Error(`${code}.${d.kind}: ${d.frequency} vs ${label.frequency}`);
      }
    }
  });

  it('is case-insensitive in the country and null for unknown kinds', () => {
    expect(packDeadlineLabel('li', 'vat_return_semiannual')).toMatchObject({ form: 'vat_return', frequency: 'half_yearly', variantNative: 'Saldosteuersatz' });
    expect(packDeadlineLabel('LI', 'vat_return_semiannual')?.variant).toBe('flat_rate_method');
    expect(packDeadlineLabel('LI', 'nope')).toBeNull();
    expect(packDeadlineLabel(null, 'vat_return')).toBeNull();
  });
});
